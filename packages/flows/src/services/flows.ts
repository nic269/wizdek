import { type Prisma, prisma } from "@repo/database";
import {
  emptyFlowDefinition,
  type FlowDefinition,
  flowDefinitionSchema,
} from "../definition/schema";
import {
  type FlowValidationResult,
  validateFlowDefinition,
} from "../definition/validate";
import { builtInRegistry } from "../nodes";
import type { NodeRegistry } from "../registry/registry";
import { recordFlowAudit } from "./audit";
import { FlowServiceError } from "./errors";

export type FlowRecord = Prisma.FlowGetPayload<object>;
export type FlowVersionRecord = Prisma.FlowVersionGetPayload<object>;

export interface FlowScope {
  flowId: string;
  organizationId: string;
}

export interface FlowWithVersion {
  flow: FlowRecord;
  /** Null only for a flow whose current version row is missing. */
  version: FlowVersionRecord | null;
}

/** Definitions are plain JSON; this only satisfies the JSON column's type. */
const toJson = (definition: FlowDefinition) =>
  definition as unknown as Prisma.InputJsonObject;

const flowNotFound = () =>
  new FlowServiceError("FLOW_NOT_FOUND", "Flow not found.");

/** Unscoped lookup, for deciding which organization a flow id belongs to. */
export const findFlowById = (flowId: string): Promise<FlowRecord | null> =>
  prisma.flow.findUnique({ where: { id: flowId } });

export interface FlowListItem extends FlowRecord {
  /** Stores the flow is active on. */
  activeStoreCount: number;
  lastRun: {
    completedAt: Date | null;
    createdAt: Date;
    id: string;
    /** Items of the run in each status, across all nodes. */
    itemCounts: Record<string, number>;
    itemCount: number;
    number: number;
    status: string;
    storeName: string;
  } | null;
  /** How many steps the current version has, its trigger included. */
  stepCount: number;
  /** The current version's trigger settings, for a one-line summary. */
  triggerConfig: Record<string, unknown> | null;
  /** The current version's trigger node type, or null without one. */
  triggerType: string | null;
  /** Who last created, renamed, archived, restored or saved the flow. */
  updatedByName: string | null;
  /** The current version number, or null before the first save. */
  version: number | null;
}

const triggerOf = (definition: FlowDefinition, registry: NodeRegistry) =>
  definition.nodes.find(
    (node) => registry.get(node.type)?.category === "trigger"
  );

/** Audit actions that change the flow itself, not its runs. */
const FLOW_EDITS = [
  "flow.created",
  "flow.updated",
  "flow.archived",
  "flow.restored",
  "flow.version_saved",
];

/** The latest editor of each flow, from the audit log. */
const lastEditors = async (organizationId: string, flowIds: string[]) => {
  const edits = await prisma.auditLog.findMany({
    distinct: ["targetId"],
    orderBy: [{ targetId: "asc" }, { createdAt: "desc" }],
    select: { actor: { select: { name: true } }, targetId: true },
    where: {
      action: { in: FLOW_EDITS },
      organizationId,
      targetId: { in: flowIds },
      targetType: "Flow",
    },
  });
  return new Map(
    edits.map((edit) => [edit.targetId, edit.actor?.name ?? null])
  );
};

const itemCountsByRun = async (runIds: string[]) => {
  const groups = await prisma.flowRunItem.groupBy({
    _count: { _all: true },
    by: ["runId", "status"],
    where: { runId: { in: runIds } },
  });
  const counts = new Map<string, Record<string, number>>();
  for (const group of groups) {
    const entry = counts.get(group.runId) ?? {};
    entry[group.status] = group._count._all;
    counts.set(group.runId, entry);
  }
  return counts;
};

export const listFlows = async (
  organizationId: string,
  registry: NodeRegistry = builtInRegistry
): Promise<FlowListItem[]> => {
  const flows = await prisma.flow.findMany({
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    where: { organizationId },
  });
  const versionIds = flows
    .map(({ currentVersionId }) => currentVersionId)
    .filter((id): id is string => Boolean(id));
  const flowIds = flows.map(({ id }) => id);
  const [lastRuns, versions, activations, editors] = await Promise.all([
    prisma.flowRun.findMany({
      distinct: ["flowId"],
      orderBy: [{ flowId: "asc" }, { createdAt: "desc" }],
      select: {
        completedAt: true,
        createdAt: true,
        flowId: true,
        id: true,
        itemCount: true,
        number: true,
        status: true,
        store: { select: { name: true } },
      },
      where: { organizationId },
    }),
    prisma.flowVersion.findMany({
      select: { definition: true, id: true, version: true },
      where: { id: { in: versionIds } },
    }),
    prisma.flowActivation.groupBy({
      _count: { _all: true },
      by: ["flowId"],
      where: { flowId: { in: flowIds }, status: "ACTIVE" },
    }),
    lastEditors(organizationId, flowIds),
  ]);
  const itemCounts = await itemCountsByRun(lastRuns.map(({ id }) => id));
  const activeByFlow = new Map(
    activations.map((group) => [group.flowId, group._count._all])
  );
  const runByFlow = new Map(lastRuns.map((run) => [run.flowId, run]));
  const versionById = new Map(versions.map((version) => [version.id, version]));
  return flows.map((flow) => {
    const run = runByFlow.get(flow.id);
    const version = flow.currentVersionId
      ? versionById.get(flow.currentVersionId)
      : undefined;
    const definition = version
      ? flowDefinitionSchema.safeParse(version.definition)
      : undefined;
    const nodes = definition?.success ? definition.data : undefined;
    const trigger = nodes ? triggerOf(nodes, registry) : undefined;
    return {
      ...flow,
      activeStoreCount: activeByFlow.get(flow.id) ?? 0,
      lastRun: run
        ? {
            completedAt: run.completedAt,
            createdAt: run.createdAt,
            id: run.id,
            itemCount: run.itemCount,
            itemCounts: itemCounts.get(run.id) ?? {},
            number: run.number,
            status: run.status,
            storeName: run.store.name,
          }
        : null,
      stepCount: nodes?.nodes.length ?? 0,
      triggerConfig: trigger?.config ?? null,
      triggerType: trigger?.type ?? null,
      updatedByName: editors.get(flow.id) ?? null,
      version: version?.version ?? null,
    };
  });
};

export interface FlowVersionListItem {
  createdAt: Date;
  createdByName: string | null;
  id: string;
  version: number;
}

/** A flow's saved versions, newest first. */
export const listFlowVersions = async (
  scope: FlowScope,
  limit = 20
): Promise<FlowVersionListItem[]> => {
  const versions = await prisma.flowVersion.findMany({
    orderBy: { version: "desc" },
    select: { createdAt: true, createdById: true, id: true, version: true },
    take: limit,
    where: {
      flow: { id: scope.flowId, organizationId: scope.organizationId },
    },
  });
  const authorIds = [
    ...new Set(versions.map(({ createdById }) => createdById).filter(Boolean)),
  ] as string[];
  const authors = await prisma.user.findMany({
    select: { id: true, name: true },
    where: { id: { in: authorIds } },
  });
  const names = new Map(authors.map(({ id, name }) => [id, name]));
  return versions.map(({ createdById, ...version }) => ({
    ...version,
    createdByName: createdById ? (names.get(createdById) ?? null) : null,
  }));
};

/** One saved version of a flow, its definition included. */
export const getFlowVersion = async (
  scope: FlowScope,
  version: number
): Promise<FlowVersionRecord> => {
  const found = await prisma.flowVersion.findFirst({
    where: {
      flow: { id: scope.flowId, organizationId: scope.organizationId },
      version,
    },
  });
  if (!found) {
    throw new FlowServiceError("FLOW_NOT_FOUND", "Flow version not found.");
  }
  return found;
};

export const getFlow = async (scope: FlowScope): Promise<FlowWithVersion> => {
  const flow = await prisma.flow.findFirst({
    where: { id: scope.flowId, organizationId: scope.organizationId },
  });
  if (!flow) {
    throw flowNotFound();
  }
  const version = flow.currentVersionId
    ? await prisma.flowVersion.findUnique({
        where: { id: flow.currentVersionId },
      })
    : null;
  return { flow, version };
};

/** Reads a stored definition, which was validated for shape when it was saved. */
export const readDefinition = (version: FlowVersionRecord): FlowDefinition =>
  flowDefinitionSchema.parse(version.definition);

export const validateDefinition = (
  definition: FlowDefinition,
  registry: NodeRegistry = builtInRegistry
): FlowValidationResult => validateFlowDefinition(definition, registry.list());

/** Creates a flow with an empty first version. */
export const createFlow = (input: {
  actorId: string;
  description?: string | undefined;
  name: string;
  organizationId: string;
}): Promise<FlowWithVersion> =>
  prisma.$transaction(async (transaction) => {
    const flow = await transaction.flow.create({
      data: {
        createdById: input.actorId,
        description: input.description?.trim() || null,
        name: input.name.trim(),
        organizationId: input.organizationId,
      },
    });
    const version = await transaction.flowVersion.create({
      data: {
        createdById: input.actorId,
        definition: toJson(emptyFlowDefinition()),
        flowId: flow.id,
        version: 1,
      },
    });
    await recordFlowAudit(transaction, {
      action: "flow.created",
      actorId: input.actorId,
      metadata: { name: flow.name },
      organizationId: input.organizationId,
      targetId: flow.id,
      targetType: "Flow",
    });
    return {
      flow: await transaction.flow.update({
        data: { currentVersionId: version.id },
        where: { id: flow.id },
      }),
      version,
    };
  });

/** Which audit event a change to a flow is recorded as. */
/** Leaving the archive, to a draft or straight to active, is a restore. */
const updateAction = (status: FlowRecord["status"] | undefined) => {
  if (status === "ARCHIVED") {
    return "flow.archived" as const;
  }
  if (status === "ACTIVE" || status === "DRAFT") {
    return "flow.restored" as const;
  }
  return "flow.updated" as const;
};

export const updateFlow = (
  scope: FlowScope,
  changes: {
    description?: string | null | undefined;
    name?: string | undefined;
    status?: FlowRecord["status"] | undefined;
  },
  actorId: string
): Promise<FlowRecord> =>
  prisma.$transaction(async (transaction) => {
    const { count } = await transaction.flow.updateMany({
      data: {
        ...(changes.description === undefined
          ? {}
          : { description: changes.description?.trim() || null }),
        ...(changes.name === undefined ? {} : { name: changes.name.trim() }),
        ...(changes.status === undefined ? {} : { status: changes.status }),
      },
      where: { id: scope.flowId, organizationId: scope.organizationId },
    });
    if (count === 0) {
      throw flowNotFound();
    }
    const flow = await transaction.flow.findUniqueOrThrow({
      where: { id: scope.flowId },
    });
    await recordFlowAudit(transaction, {
      action: updateAction(changes.status),
      actorId,
      metadata: { name: flow.name },
      organizationId: scope.organizationId,
      targetId: flow.id,
      targetType: "Flow",
    });
    return flow;
  });

/**
 * Saves the definition as a new immutable version. `baseVersion` is the
 * version the editor loaded; when someone else has saved since, the save is
 * refused instead of overwriting their work. A draft may be saved while it
 * still has validation issues; they are returned with it.
 */
export const saveFlowVersion = (
  scope: FlowScope,
  input: { actorId: string; baseVersion: number; definition: unknown },
  registry: NodeRegistry = builtInRegistry
): Promise<{
  flow: FlowRecord;
  validation: FlowValidationResult;
  version: FlowVersionRecord;
}> => {
  const parsed = flowDefinitionSchema.safeParse(input.definition);
  if (!parsed.success) {
    return Promise.reject(
      new FlowServiceError(
        "DEFINITION_INVALID",
        `The flow definition is malformed: ${parsed.error.issues[0]?.message ?? "invalid data"}.`
      )
    );
  }
  const definition = parsed.data;

  return prisma.$transaction(async (transaction) => {
    // Locks the flow row so two saves cannot both pass the version check.
    const locked = await transaction.$queryRaw<{ id: string }[]>`
      SELECT id FROM flow
      WHERE id = ${scope.flowId} AND "organizationId" = ${scope.organizationId}
      FOR UPDATE`;
    if (locked.length === 0) {
      throw flowNotFound();
    }
    const latest = await transaction.flowVersion.findFirst({
      orderBy: { version: "desc" },
      select: { version: true },
      where: { flowId: scope.flowId },
    });
    const currentVersion = latest?.version ?? 0;
    if (currentVersion !== input.baseVersion) {
      throw new FlowServiceError(
        "VERSION_CONFLICT",
        "This flow was changed by someone else. Reload it before saving."
      );
    }
    const version = await transaction.flowVersion.create({
      data: {
        createdById: input.actorId,
        definition: toJson(definition),
        flowId: scope.flowId,
        version: currentVersion + 1,
      },
    });
    const flow = await transaction.flow.update({
      data: { currentVersionId: version.id },
      where: { id: scope.flowId },
    });
    await recordFlowAudit(transaction, {
      action: "flow.version_saved",
      actorId: input.actorId,
      metadata: { name: flow.name, version: version.version },
      organizationId: scope.organizationId,
      targetId: flow.id,
      targetType: "Flow",
    });
    return {
      flow,
      validation: validateDefinition(definition, registry),
      version,
    };
  });
};
