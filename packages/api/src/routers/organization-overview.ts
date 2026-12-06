import { hasPermission } from "@repo/auth/permissions";
import { prisma } from "@repo/database";
import { ApiError } from "../errors";
import { requireUser } from "./authz";
import { os } from "./implementer";

const RECENT_FUNCTION_RUNS = 5;
const GRAPHQL_ACTIONS = ["shopify.graphql.query", "shopify.graphql.mutation"];

const requireActiveMember = async (userId: string, organizationId: string) => {
  const membership = await prisma.membership.findUnique({
    select: { status: true },
    where: { userId_organizationId: { organizationId, userId } },
  });
  if (membership?.status !== "ACTIVE") {
    throw new ApiError(
      "FORBIDDEN",
      "You are not a member of this organization.",
      403
    );
  }
};

/** Each setup step is done once it happened in the organization. */
const setupOf = async (organizationId: string) => {
  const [store, query, members, invitation] = await Promise.all([
    prisma.shopifyStore.findFirst({
      select: { id: true },
      where: { organizationId },
    }),
    prisma.auditLog.findFirst({
      select: { id: true },
      where: { action: { in: GRAPHQL_ACTIONS }, organizationId },
    }),
    prisma.membership.count({ where: { organizationId, status: "ACTIVE" } }),
    prisma.invitation.findFirst({
      select: { id: true },
      where: { organizationId },
    }),
  ]);
  return {
    hasQuery: query !== null,
    hasStore: store !== null,
    hasTeammates: members > 1 || invitation !== null,
  };
};

/** Flow runs and stand-alone function runs created since the start of today. */
const runsTodayOf = async (
  organizationId: string,
  since: Date,
  can: { flows: boolean; functions: boolean }
) => {
  const flowWhere = { createdAt: { gte: since }, organizationId };
  const functionWhere = { ...flowWhere, flowRunId: null };
  const [flowTotal, flowFailed, functionTotal, functionFailed] =
    await Promise.all([
      can.flows ? prisma.flowRun.count({ where: flowWhere }) : 0,
      can.flows
        ? prisma.flowRun.count({
            where: {
              ...flowWhere,
              status: { in: ["FAILED", "PARTIALLY_FAILED"] },
            },
          })
        : 0,
      can.functions
        ? prisma.codeFunctionRun.count({ where: functionWhere })
        : 0,
      can.functions
        ? prisma.codeFunctionRun.count({
            where: {
              ...functionWhere,
              status: { in: ["FAILED", "TIMED_OUT"] },
            },
          })
        : 0,
    ]);
  return {
    failed: flowFailed + functionFailed,
    total: flowTotal + functionTotal,
  };
};

/** Completed backups since the start of the week, and the newest one ever. */
const backupsThisWeekOf = async (organizationId: string, since: Date) => {
  const [count, last] = await Promise.all([
    prisma.databaseBackup.count({
      where: { createdAt: { gte: since }, organizationId, status: "COMPLETED" },
    }),
    prisma.databaseBackup.findFirst({
      orderBy: { completedAt: "desc" },
      select: { completedAt: true },
      where: {
        completedAt: { not: null },
        organizationId,
        status: "COMPLETED",
      },
    }),
  ]);
  return { count, lastAt: last?.completedAt ?? null };
};

/** The newest function runs started on their own; flows show their own runs. */
const recentFunctionRunsOf = async (organizationId: string) => {
  const runs = await prisma.codeFunctionRun.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      createdAt: true,
      durationMs: true,
      exitCode: true,
      function: { select: { name: true } },
      functionId: true,
      id: true,
      number: true,
      startedAt: true,
      status: true,
    },
    take: RECENT_FUNCTION_RUNS,
    where: { flowRunId: null, organizationId },
  });
  return runs.map(({ function: fn, ...run }) => ({
    ...run,
    functionName: fn.name,
  }));
};

export const organizationOverview = os.organizations.overview.handler(
  async ({ context, input }) => {
    const user = await requireUser(context.headers);
    const { organizationId } = input;
    await requireActiveMember(user.id, organizationId);
    const allowed = (module: string) =>
      hasPermission({
        action: "read",
        module,
        organizationId,
        userId: user.id,
      });
    const [flows, functions, databases] = await Promise.all([
      allowed("flows"),
      allowed("functions"),
      allowed("databases"),
    ]);
    const [setup, runsToday, backupsThisWeek, recentFunctionRuns] =
      await Promise.all([
        setupOf(organizationId),
        flows || functions
          ? runsTodayOf(organizationId, input.todaySince, { flows, functions })
          : null,
        databases ? backupsThisWeekOf(organizationId, input.weekSince) : null,
        functions ? recentFunctionRunsOf(organizationId) : null,
      ]);
    return {
      data: { backupsThisWeek, recentFunctionRuns, runsToday, setup },
    };
  }
);
