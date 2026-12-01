import { randomUUID } from "node:crypto";
import { prisma } from "@repo/database";
import {
  builtInRegistry,
  createFlow,
  executeFlowRun,
  saveFlowVersion,
} from "@repo/flows";
import {
  createFunction,
  executeFlowAction,
  saveFiles,
  setFlowActions,
} from "@repo/functions";
import { fakeExit, startFakeRunner } from "@repo/functions/testing";
import { afterAll, expect, it, vi } from "vitest";
import { createApiHarness } from "./support";

vi.mock("@repo/auth/session", () => ({ getCurrentSession: vi.fn() }));
const { createActor, cleanup } = createApiHarness();
afterAll(cleanup);

const node = (
  id: string,
  type: string,
  config: Record<string, unknown> = {}
) => ({ config, id, name: id, position: { x: 0, y: 0 }, type });

it("resumes a chain of named actions without repeating its completed function call", async () => {
  const owner = await createActor("Owner");
  const scope = { actorId: owner.userId, organizationId: owner.organizationId };
  const store = await prisma.shopifyStore.create({
    data: {
      apiVersion: "2026-10",
      name: "Action fixture",
      organizationId: owner.organizationId,
      shopDomain: `action-${randomUUID()}.myshopify.com`,
      status: "CONNECTED",
      strategy: "STATIC_TOKEN",
    },
  });
  const runner = await startFakeRunner();
  vi.stubEnv("FUNCTIONS_RUNNER_URL", runner.url);
  vi.stubEnv("FUNCTIONS_RUNNER_TOKEN", runner.token);
  try {
    const fn = await createFunction({
      ...scope,
      name: "Orders",
      runtime: "NODE",
    });
    const source = [
      "/** @action Create order */",
      "export function createOrder(variantId: string) { return { id: variantId }; }",
      "/** @action Inspect order */",
      "export function inspectOrder(orderId: string) { return { inspected: orderId }; }",
    ].join("\n");
    await saveFiles({
      ...scope,
      expectedHash: fn.sourceHash,
      files: [{ content: source, path: "index.ts" }],
      functionId: fn.id,
    });
    await setFlowActions({
      ...scope,
      flowActionKeys: ["createOrder", "inspectOrder"],
      functionId: fn.id,
    });
    runner.state.script = function* ({ request }) {
      yield fakeExit({
        result:
          request.actionKey === "createOrder"
            ? { id: "test-order" }
            : { inspected: request.params.orderId },
      });
    };
    const { flow } = await createFlow({ ...scope, name: "Order chain" });
    const { version } = await saveFlowVersion(
      { ...scope, flowId: flow.id },
      {
        actorId: owner.userId,
        baseVersion: 1,
        definition: {
          edges: [
            {
              id: "first",
              source: "trigger",
              sourceHandle: "main",
              target: "create",
            },
            {
              id: "second",
              source: "create",
              sourceHandle: "main",
              target: "inspect",
            },
          ],
          nodes: [
            node("trigger", "trigger.manual"),
            node("create", "function.action", {
              actionKey: "createOrder",
              functionId: fn.id,
              params: { variantId: "{{ $trigger.variantId }}" },
            }),
            node("inspect", "function.action", {
              actionKey: "inspectOrder",
              functionId: fn.id,
              params: { orderId: "{{ $json.id }}" },
            }),
          ],
          schemaVersion: 1,
        },
      }
    );
    const run = await prisma.flowRun.create({
      data: {
        flowId: flow.id,
        flowVersionId: version.id,
        number: 1,
        organizationId: owner.organizationId,
        startedById: owner.userId,
        storeId: store.id,
        triggerPayload: { variantId: "test-variant" },
        triggerType: "manual",
      },
    });
    const deps = {
      createStoreClient: () =>
        Promise.resolve({ requestWithRetry: vi.fn(), store } as never),
      executeFunctionAction: executeFlowAction,
      readAsset: vi.fn(),
      registry: builtInRegistry,
    };
    const shutdown = new AbortController();
    expect(
      await executeFlowRun(run.id, {
        ...deps,
        executeFunctionAction: async (input) => {
          await executeFlowAction(input);
          // The Function run persisted its result before the Flow item could checkpoint.
          shutdown.abort();
          throw new Error("Worker interrupted");
        },
        signal: shutdown.signal,
      })
    ).toBe("interrupted");
    expect(await executeFlowRun(run.id, deps)).toBe("finished");
    expect(
      await prisma.flowRunItem.findFirstOrThrow({
        where: { nodeId: "inspect", runId: run.id },
      })
    ).toMatchObject({
      input: { id: "test-order" },
      output: { inspected: "test-order" },
      status: "SUCCEEDED",
    });
    expect(
      runner.state.requests.map(({ actionKey, params }) => ({
        actionKey,
        params,
      }))
    ).toEqual([
      { actionKey: "createOrder", params: { variantId: "test-variant" } },
      { actionKey: "inspectOrder", params: { orderId: "test-order" } },
    ]);
  } finally {
    vi.unstubAllEnvs();
    await runner.close();
  }
});
