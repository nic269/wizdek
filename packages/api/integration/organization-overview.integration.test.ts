import { randomUUID } from "node:crypto";
import { prisma } from "@repo/database";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApiHarness } from "./support";

vi.mock("@repo/auth/session", () => ({ getCurrentSession: vi.fn() }));

const {
  call,
  cleanup,
  createActor,
  createActorWithPermissions,
  createOrganization,
} = createApiHarness();

afterAll(cleanup);

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const todaySince = new Date(now - 60 * 60 * 1000);
const weekSince = new Date(now - 3 * DAY);

const overviewPath = (organizationId: string) =>
  `/api/organizations/${organizationId}/overview?todaySince=${encodeURIComponent(
    todaySince.toISOString()
  )}&weekSince=${encodeURIComponent(weekSince.toISOString())}`;

const createFunction = (organizationId: string, name: string) =>
  prisma.codeFunction.create({
    data: { name, organizationId, runtime: "NODE", sourceHash: "hash" },
  });

describe("organizations.overview", () => {
  it("starts with an open checklist and empty figures", async () => {
    const owner = await createActor("Owner");
    const response = await call(
      owner,
      "GET",
      overviewPath(owner.organizationId)
    );
    expect(response.status).toBe(200);
    expect(response.json.data).toEqual({
      backupsThisWeek: { count: 0, lastAt: null },
      recentFunctionRuns: [],
      runsToday: { failed: 0, total: 0 },
      setup: { hasQuery: false, hasStore: false, hasTeammates: false },
    });
  });

  it("marks setup steps done and counts today's runs and this week's backups", async () => {
    const organization = await createOrganization();
    const owner = await createActor("Owner", organization);
    const { organizationId } = owner;
    const store = await prisma.shopifyStore.create({
      data: {
        apiVersion: "2026-04",
        name: "Overview store",
        organizationId,
        shopDomain: `overview-${randomUUID()}.myshopify.com`,
        strategy: "STATIC_TOKEN",
      },
    });
    await prisma.invitation.create({
      data: {
        email: `teammate-${randomUUID()}@example.com`,
        expiresAt: new Date(now + DAY),
        organizationId,
        tokenHash: randomUUID(),
      },
    });
    await prisma.auditLog.create({
      data: {
        action: "shopify.graphql.query",
        actorId: owner.userId,
        organizationId,
        targetId: store.id,
        targetType: "ShopifyStore",
      },
    });
    const fn = await createFunction(organizationId, "export-orders");
    const run = (number: number, status: "SUCCEEDED" | "FAILED", at: Date) =>
      prisma.codeFunctionRun.create({
        data: {
          createdAt: at,
          durationMs: 1200,
          exitCode: status === "SUCCEEDED" ? 0 : 1,
          functionId: fn.id,
          number,
          organizationId,
          params: {},
          sourceHash: "hash",
          status,
          trigger: "MANUAL",
        },
      });
    await run(1, "SUCCEEDED", new Date(now - 2 * DAY));
    await run(2, "FAILED", new Date(now - 10 * 60 * 1000));
    await run(3, "SUCCEEDED", new Date(now - 5 * 60 * 1000));
    const backup = (status: "COMPLETED" | "FAILED", at: Date) =>
      prisma.databaseBackup.create({
        data: {
          completedAt: at,
          connectionName: "Reporting",
          createdAt: at,
          databaseName: "reporting",
          engine: "POSTGRESQL",
          organizationId,
          status,
        },
      });
    const lastBackup = new Date(now - DAY);
    await backup("COMPLETED", new Date(now - 10 * DAY));
    await backup("COMPLETED", lastBackup);
    await backup("FAILED", new Date(now - 2 * 60 * 60 * 1000));

    const response = await call(owner, "GET", overviewPath(organizationId));
    expect(response.status).toBe(200);
    const { data } = response.json;
    expect(data.setup).toEqual({
      hasQuery: true,
      hasStore: true,
      hasTeammates: true,
    });
    expect(data.runsToday).toEqual({ failed: 1, total: 2 });
    expect(data.backupsThisWeek).toEqual({
      count: 1,
      lastAt: lastBackup.toISOString(),
    });
    expect(
      data.recentFunctionRuns.map(
        (item: { functionName: string; number: number }) =>
          `${item.functionName} #${item.number}`
      )
    ).toEqual(["export-orders #3", "export-orders #2", "export-orders #1"]);
  });

  it("leaves out the parts the caller can't read", async () => {
    const { organizationId } = await createActor("Owner");
    const reader = await createActorWithPermissions(organizationId, [
      { action: "read", module: "flows" },
    ]);
    const response = await call(reader, "GET", overviewPath(organizationId));
    expect(response.status).toBe(200);
    expect(response.json.data.backupsThisWeek).toBeNull();
    expect(response.json.data.recentFunctionRuns).toBeNull();
    expect(response.json.data.runsToday).toEqual({ failed: 0, total: 0 });
  });

  it("refuses people outside the organization", async () => {
    const owner = await createActor("Owner");
    const outsider = await createActor("Owner");
    const response = await call(
      outsider,
      "GET",
      overviewPath(owner.organizationId)
    );
    expect(response.status).toBe(403);
    const anonymous = await call(
      null,
      "GET",
      overviewPath(owner.organizationId)
    );
    expect(anonymous.status).toBe(401);
  });
});
