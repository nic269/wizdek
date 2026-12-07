import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { type Prisma, prisma } from "@repo/database";
import { recordFunctionAudit } from "../audit";
import {
  ACTIVE_RUN_STATUSES,
  describeParamErrors,
  functionActionsOf,
  isParamsSchema,
  validateParams,
} from "../definition";
import { FunctionsError, runNotFound } from "../errors";
import { functionsDisabled, functionsEnabled, runtimeUrl } from "../keys";
import { reinstallForRun } from "./deps";
import { loadEnvForRun } from "./env-vars";
import {
  type CodeFunctionRunRecord,
  executeRun,
  stopActiveRun,
} from "./execute";
import {
  type CodeFunctionRecord,
  type FunctionScope,
  getFunction,
  requireMainHandler,
} from "./functions";
import { newRuntimeToken, runtimeEnvOf } from "./run-token";

export type { CodeFunctionRunRecord } from "./execute";
export type CodeFunctionRunSummary = Omit<
  CodeFunctionRunRecord,
  "output" | "outputLineTimes"
>;

export type RunTrigger = CodeFunctionRunRecord["trigger"];

export interface RunScope {
  organizationId: string;
  runId: string;
}

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

/** Unscoped lookup, for deciding which organization a run belongs to. */
export const findRunById = (
  runId: string
): Promise<CodeFunctionRunSummary | null> =>
  prisma.codeFunctionRun.findUnique({
    omit: { output: true, outputLineTimes: true },
    where: { id: runId },
  });

export const getRun = async ({
  organizationId,
  runId,
}: RunScope): Promise<CodeFunctionRunRecord> => {
  const run = await prisma.codeFunctionRun.findFirst({
    where: { id: runId, organizationId },
  });
  if (!run) {
    throw runNotFound();
  }
  return run;
};

/** A function's runs, newest first, without their output. */
export const listRuns = async (
  scope: FunctionScope,
  page: { cursor?: string | undefined; limit?: number | undefined } = {}
): Promise<{ nextCursor: string | null; runs: CodeFunctionRunSummary[] }> => {
  const limit = Math.min(page.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  const runs = await prisma.codeFunctionRun.findMany({
    ...(page.cursor ? { cursor: { id: page.cursor }, skip: 1 } : {}),
    omit: { output: true, outputLineTimes: true },
    orderBy: { number: "desc" },
    take: limit + 1,
    where: {
      functionId: scope.functionId,
      organizationId: scope.organizationId,
    },
  });
  const more = runs.length > limit;
  const shown = more ? runs.slice(0, limit) : runs;
  return {
    nextCursor: more ? (shown.at(-1)?.id ?? null) : null,
    runs: shown,
  };
};

interface FlowInvocation {
  flowRunId: string;
  invocationKey: string;
  storeId: string;
}

const awaitExistingRun = async (
  run: CodeFunctionRunRecord,
  signal?: AbortSignal
): Promise<CodeFunctionRunRecord> => {
  let latest = run;
  while (latest.status === "RUNNING" || latest.status === "QUEUED") {
    await delay(500, undefined, { signal });
    latest = await getRun({
      organizationId: run.organizationId,
      runId: run.id,
    });
  }
  return latest;
};

interface StartRunInput extends FunctionScope {
  actionKey?: string | undefined;
  actorId?: string | null | undefined;
  flow?: FlowInvocation;
  params: Record<string, unknown>;
  /** The schedule that fired, for runs it starts. */
  scheduleId?: string | undefined;
  signal?: AbortSignal | undefined;
  trigger: RunTrigger;
}

const handlerSchema = (fn: CodeFunctionRecord, actionKey?: string) => {
  if (!actionKey) {
    requireMainHandler(fn);
    return isParamsSchema(fn.paramsSchema) ? fn.paramsSchema : null;
  }
  const action = functionActionsOf(fn.actions).find(
    (candidate) => candidate.key === actionKey
  );
  if (!action || fn.paramsStale) {
    throw new FunctionsError(
      "PARAMS_INVALID",
      "This action is unavailable. Save the function and check its signature."
    );
  }
  return action.schema;
};

const findFlowInvocation = async (
  db: Pick<Prisma.TransactionClient, "codeFunctionRun">,
  input: StartRunInput
) => {
  if (!input.flow) {
    return null;
  }
  const existing = await db.codeFunctionRun.findUnique({
    where: { flowInvocationKey: input.flow.invocationKey },
  });
  if (
    existing &&
    (existing.organizationId !== input.organizationId ||
      existing.functionId !== input.functionId ||
      existing.actionKey !== input.actionKey ||
      existing.flowStoreId !== input.flow.storeId)
  ) {
    throw new FunctionsError(
      "INVALID_SETTINGS",
      "The existing Flow invocation belongs to another action."
    );
  }
  return existing;
};

const assertActionAvailable = async (
  db: Prisma.TransactionClient,
  fn: CodeFunctionRecord,
  actionKey: string,
  flow?: FlowInvocation
) => {
  // Serialize publication and source edits with the dispatch decision.
  const [current] = await db.$queryRaw<
    {
      sourceHash: string;
      flowActionKeys: string[];
      paramsStale: boolean;
      paramsError: string | null;
    }[]
  >`
    SELECT "sourceHash","flowActionKeys","paramsStale","paramsError" FROM "code_function" WHERE "id" = ${fn.id} FOR SHARE`;
  if (
    !current ||
    current.paramsStale ||
    current.paramsError ||
    current.sourceHash !== fn.sourceHash
  ) {
    throw new FunctionsError(
      "SOURCE_CONFLICT",
      "The function changed before this action started."
    );
  }
  if (!flow) {
    return;
  }
  // Hold the parent status through dispatch, so a finished or canceled Flow
  // can never start a new child, even after its old child records are pruned.
  const active = await db.$queryRaw<
    { id: string }[]
  >`SELECT "id" FROM "flow_run"
    WHERE "id" = ${flow.flowRunId} AND "organizationId" = ${fn.organizationId} AND "storeId" = ${flow.storeId}
    AND "status" IN ('QUEUED','RUNNING') AND "cancelRequestedAt" IS NULL FOR SHARE`;
  if (!active.length) {
    throw new FunctionsError(
      "INVALID_SETTINGS",
      "This Flow is no longer active."
    );
  }
  if (!current.flowActionKeys.includes(actionKey)) {
    throw new FunctionsError(
      "INVALID_SETTINGS",
      "This action is no longer available in Flows."
    );
  }
  const otherStore = await db.codeFunctionGrant.findFirst({
    select: { id: true },
    where: {
      functionId: fn.id,
      kind: "STORE",
      resourceId: { not: flow.storeId },
    },
  });
  if (otherStore) {
    throw new FunctionsError(
      "INVALID_GRANT",
      "The function has a store connection outside the store selected for this flow."
    );
  }
};

/**
 * Starts a run of a function's saved source. Execution continues in the
 * background; `completion` settles with the finished run for callers that
 * wait for it.
 */
export const startRun = async (
  input: StartRunInput
): Promise<{
  completion: Promise<CodeFunctionRunRecord>;
  run: CodeFunctionRunRecord;
}> => {
  const prior = await findFlowInvocation(prisma, input);
  if (prior) {
    return { completion: awaitExistingRun(prior, input.signal), run: prior };
  }
  if (!functionsEnabled()) {
    throw functionsDisabled();
  }
  const fn = await getFunction(input);
  if (fn.depsStatus === "BUILDING") {
    throw new FunctionsError(
      "DEPS_NOT_READY",
      "The packages are still installing. Run it again when they are ready."
    );
  }
  if (fn.depsStatus === "FAILED") {
    throw new FunctionsError(
      "DEPS_NOT_READY",
      "The packages failed to install. Fix the manifest or install them again."
    );
  }
  const schema = handlerSchema(fn, input.actionKey);
  const validation = validateParams(schema, input.params, input.actionKey);
  if (!validation.ok) {
    throw new FunctionsError(
      "PARAMS_INVALID",
      `Check the parameters: ${describeParamErrors(validation.errors)}.`
    );
  }

  const { plainNames, variables } = await loadEnvForRun(fn);
  const helpersUrl = runtimeUrl();
  const runtimeToken = helpersUrl ? newRuntimeToken() : null;
  const { run, replay } = await prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${fn.id}, 0))::text AS locked`;
    const concurrent = await findFlowInvocation(db, input);
    if (concurrent) {
      return { replay: true, run: concurrent };
    }
    if (input.actionKey) {
      await assertActionAvailable(db, fn, input.actionKey, input.flow);
    }
    const last = await db.codeFunctionRun.aggregate({
      _max: { number: true },
      where: { functionId: fn.id },
    });
    const created = await db.codeFunctionRun.create({
      data: {
        actionKey: input.actionKey ?? null,
        functionId: fn.id,
        ...(input.flow
          ? {
              flowInvocationKey: input.flow.invocationKey,
              flowRunId: input.flow.flowRunId,
              flowStoreId: input.flow.storeId,
            }
          : {}),
        number: (last._max.number ?? 0) + 1,
        organizationId: fn.organizationId,
        params: validation.params as Prisma.InputJsonObject,
        runtimeTokenHash: runtimeToken?.hash ?? null,
        scheduleId: input.scheduleId ?? null,
        sourceHash: fn.sourceHash,
        startedById: input.actorId ?? null,
        trigger: input.trigger,
      },
    });
    if (input.actorId) {
      await recordFunctionAudit(db, {
        action: "function.run.started",
        actorId: input.actorId,
        metadata: {
          name: fn.name,
          runNumber: created.number,
          trigger: input.trigger,
        },
        organizationId: fn.organizationId,
        targetId: created.id,
        targetType: "CodeFunctionRun",
      });
    }
    return { replay: false, run: created };
  });
  if (replay) {
    return { completion: awaitExistingRun(run, input.signal), run };
  }

  const env =
    helpersUrl && runtimeToken
      ? {
          ...variables,
          ...runtimeEnvOf({
            functionId: fn.id,
            organizationId: fn.organizationId,
            runId: run.id,
            token: runtimeToken.token,
            trigger: input.trigger,
            url: helpersUrl,
          }),
        }
      : variables;
  const completion = executeRun(
    {
      env,
      files: fn.files.map(({ content, path }) => ({ content, path })),
      ...(input.actionKey ? { actionKey: input.actionKey } : {}),
      memoryMb: fn.memoryMb,
      params: validation.params,
      runId: run.id,
      runtime: fn.runtime,
      timeoutSeconds: fn.timeoutSeconds,
      ...(schema ? { paramOrder: schema["x-order"] } : {}),
      ...(fn.depsKey ? { depsKey: fn.depsKey } : {}),
    },
    {
      plainNames,
      ...(fn.depsKey ? { reinstallDeps: () => reinstallForRun(fn) } : {}),
    }
  );
  return { completion, run };
};

/** Reattaches to the same Function run on Flow resume, including completed runs. */
export const executeFlowAction = async (
  input: FunctionScope & {
    actionKey: string;
    flowRunId: string;
    nodeId: string;
    itemKey: string;
    storeId: string;
    params: Record<string, unknown>;
    signal?: AbortSignal | undefined;
  }
): Promise<unknown> => {
  input.signal?.throwIfAborted();
  const flow = await prisma.flowRun.findFirst({
    select: { startedById: true },
    where: {
      id: input.flowRunId,
      organizationId: input.organizationId,
      storeId: input.storeId,
    },
  });
  if (!flow) {
    throw new FunctionsError(
      "INVALID_SETTINGS",
      "Flow run context does not match the function's organization and store."
    );
  }
  const invocationKey = createHash("sha256")
    .update(JSON.stringify([input.flowRunId, input.nodeId, input.itemKey]))
    .digest("hex");
  const { completion } = await startRun({
    ...input,
    actorId: flow.startedById,
    flow: { flowRunId: input.flowRunId, invocationKey, storeId: input.storeId },
    trigger: "FLOW",
  });
  // Worker shutdown detaches the waiter. The invocation remains durable for resume.
  const { signal } = input;
  const finished = signal
    ? await new Promise<CodeFunctionRunRecord>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        completion
          .then(resolve, reject)
          .finally(() => signal.removeEventListener("abort", abort));
        if (signal.aborted) {
          abort();
        }
      })
    : await completion;
  if (finished.status !== "SUCCEEDED") {
    throw new FunctionsError(
      "INVALID_SETTINGS",
      finished.error ?? `Function action ended with status ${finished.status}.`
    );
  }
  return finished.result;
};

/** Stops a queued or running run. */
export const cancelRun = async (
  input: RunScope & { actorId: string }
): Promise<CodeFunctionRunSummary> => {
  const run = await getRun(input);
  const marked = await prisma.codeFunctionRun.updateMany({
    data: { cancelRequestedAt: new Date() },
    where: { id: run.id, status: { in: [...ACTIVE_RUN_STATUSES] } },
  });
  if (marked.count === 0) {
    throw new FunctionsError(
      "RUN_NOT_ACTIVE",
      "This run has already finished."
    );
  }
  await recordFunctionAudit(prisma, {
    action: "function.run.canceled",
    actorId: input.actorId,
    metadata: { runNumber: run.number },
    organizationId: run.organizationId,
    targetId: run.id,
    targetType: "CodeFunctionRun",
  });
  if (!stopActiveRun(run.id)) {
    // No process is executing it, so nothing else will finish the row.
    await prisma.codeFunctionRun.updateMany({
      data: {
        finishedAt: new Date(),
        runtimeTokenHash: null,
        status: "CANCELED",
      },
      where: { id: run.id, status: { in: [...ACTIVE_RUN_STATUSES] } },
    });
  }
  const {
    output: _output,
    outputLineTimes: _outputLineTimes,
    ...summary
  } = await getRun(input);
  return summary;
};

/**
 * Marks runs that a stopped server left queued or running as failed. Call
 * once at startup, before new runs begin.
 */
export const failInterruptedRuns = async (
  before: Date = new Date()
): Promise<number> => {
  const result = await prisma.codeFunctionRun.updateMany({
    data: {
      error: "The server restarted while this run was in progress.",
      finishedAt: new Date(),
      runtimeTokenHash: null,
      status: "FAILED",
    },
    where: {
      createdAt: { lt: before },
      status: { in: [...ACTIVE_RUN_STATUSES] },
    },
  });
  return result.count;
};
