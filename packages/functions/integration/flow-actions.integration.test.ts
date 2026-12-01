import { prisma } from "@repo/database";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  createFunction,
  executeFlowAction,
  getTriggeredRun,
  listFlowActions,
  pruneRuns,
  saveFiles,
  setFlowActions,
  startRun,
} from "../src";
import { FUNCTION_LIMITS } from "../src/definition";
import type { FakeRunner } from "../src/testing/fake-runner";
import { createOrganization, useFakeRunner } from "./support";

let organization: Awaited<ReturnType<typeof createOrganization>>;
let runner: FakeRunner;

beforeAll(async () => {
  organization = await createOrganization();
  runner = await useFakeRunner();
});

afterAll(async () => {
  await organization?.cleanup();
  await runner?.close();
});

it("publishes only saved actions, deduplicates concurrent calls and protects the result until the Flow finishes", async () => {
  const { actorId, organizationId } = organization;
  const fn = await createFunction({
    actorId,
    name: "Reusable steps",
    organizationId,
    runtime: "NODE",
  });
  const scope = { functionId: fn.id, organizationId };
  const files = [
    {
      content:
        "/** @action Read value */\nexport function readValue(id: string) { return { id }; }",
      path: "index.ts",
    },
  ];
  const saved = await saveFiles({
    ...scope,
    actorId,
    expectedHash: fn.sourceHash,
    files,
  });
  expect(await listFlowActions(organizationId)).toEqual([]);
  const flow = await prisma.flow.create({
    data: {
      name: "Test retention",
      organizationId,
      versions: { create: { definition: {}, version: 1 } },
    },
    include: { versions: true },
  });
  const store = await prisma.shopifyStore.create({
    data: {
      apiVersion: "2026-04",
      name: "Test store",
      organizationId,
      scopes: [],
      shopDomain: "actions-test.myshopify.com",
      strategy: "STATIC_TOKEN",
    },
  });
  const [version] = flow.versions;
  if (!version) {
    throw new Error("Expected the fixture Flow version.");
  }
  const parent = await prisma.flowRun.create({
    data: {
      flowId: flow.id,
      flowVersionId: version.id,
      number: 1,
      organizationId,
      status: "RUNNING",
      storeId: store.id,
      triggerType: "manual",
    },
  });
  const invocation = {
    ...scope,
    actionKey: "readValue",
    flowRunId: parent.id,
    itemKey: "row1",
    nodeId: "read",
    params: { id: "123" },
    storeId: store.id,
  };
  await expect(executeFlowAction(invocation)).rejects.toThrow(
    "no longer available"
  );
  await setFlowActions({ ...scope, actorId, flowActionKeys: ["readValue"] });
  expect(await listFlowActions(organizationId)).toMatchObject([
    { key: "readValue", label: "Read value" },
  ]);

  const mismatchedGrant = await prisma.codeFunctionGrant.create({
    data: {
      alias: "other",
      functionId: fn.id,
      kind: "STORE",
      resourceId: "another-store",
    },
  });
  await expect(executeFlowAction(invocation)).rejects.toThrow(
    "outside the store"
  );
  await prisma.codeFunctionGrant.delete({ where: { id: mismatchedGrant.id } });
  expect(
    await Promise.all([
      executeFlowAction(invocation),
      executeFlowAction(invocation),
    ])
  ).toEqual([{ ok: true }, { ok: true }]);
  expect(runner.state.requests).toHaveLength(1);
  const child = await prisma.codeFunctionRun.findFirstOrThrow({
    where: { flowRunId: parent.id },
  });
  expect(await getTriggeredRun(fn, child.id)).toBeNull();
  await prisma.codeFunctionRun.createMany({
    data: Array.from({ length: FUNCTION_LIMITS.runsKept }, (_, i) => ({
      ...scope,
      number: i + 2,
      params: {},
      sourceHash: saved.sourceHash,
      status: "SUCCEEDED" as const,
      trigger: "MANUAL" as const,
    })),
  });
  await pruneRuns(fn.id);
  await expect(executeFlowAction(invocation)).resolves.toEqual({ ok: true });
  expect(runner.state.requests).toHaveLength(1);
  await prisma.flowRun.update({
    data: { status: "SUCCEEDED" },
    where: { id: parent.id },
  });
  await pruneRuns(fn.id);
  expect(await prisma.codeFunctionRun.count({ where: scope })).toBe(
    FUNCTION_LIMITS.runsKept
  );
  await expect(executeFlowAction(invocation)).rejects.toThrow(
    "no longer active"
  );
  expect(runner.state.requests).toHaveLength(1);

  const { inspect } = runner.state;
  runner.state.inspect = () => ({ error: "Syntax error" });
  const invalid = await saveFiles({
    ...scope,
    actorId,
    expectedHash: saved.sourceHash,
    files: [{ content: "(", path: "index.ts" }],
  });
  expect(invalid.flowActionKeys).toEqual(["readValue"]);
  expect(await listFlowActions(organizationId)).toEqual([]);
  runner.state.inspect = inspect;
  await saveFiles({
    ...scope,
    actorId,
    expectedHash: invalid.sourceHash,
    files,
  });
  expect(await listFlowActions(organizationId)).toMatchObject([
    { key: "readValue" },
  ]);
  const replacement = await saveFiles({
    ...scope,
    actorId,
    expectedHash: saved.sourceHash,
    files: [{ content: "export function main() {}", path: "index.ts" }],
  });
  expect(replacement.flowActionKeys).toEqual([]);
  await saveFiles({
    ...scope,
    actorId,
    expectedHash: replacement.sourceHash,
    files,
  });
  expect(await listFlowActions(organizationId)).toEqual([]);
});

it("keeps main runnable and hides invalid actions after a partial inspection", async () => {
  const { organizationId, actorId } = organization;
  const fn = await createFunction({
    actorId,
    name: "Mixed handlers",
    organizationId,
    runtime: "NODE",
  });
  const { inspect } = runner.state;
  runner.state.inspect = () => ({
    actionsError: "An action needs a valid signature.",
    schema: {
      properties: { name: { type: "string" } },
      required: ["name"],
      type: "object",
      "x-order": ["name"],
    },
  });
  try {
    const scope = { functionId: fn.id, organizationId };
    const saved = await saveFiles({
      ...scope,
      actorId,
      expectedHash: fn.sourceHash,
      files: [
        {
          content: "export function main(name: string) { return name; }",
          path: "index.ts",
        },
      ],
    });
    expect(saved.paramsError).toContain("signature");
    expect(saved.actions).toEqual([]);
    await expect(
      startRun({ ...scope, params: {}, trigger: "HTTP" })
    ).rejects.toThrow("name is required");
    const { completion } = await startRun({
      ...scope,
      params: { name: "sample" },
      trigger: "HTTP",
    });
    expect((await completion).status).toBe("SUCCEEDED");
    await expect(
      startRun({
        ...scope,
        actionKey: "invalidAction",
        params: {},
        trigger: "MANUAL",
      })
    ).rejects.toThrow("unavailable");
  } finally {
    runner.state.inspect = inspect;
  }
});
