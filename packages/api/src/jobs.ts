import { purgeExpiredAuditLogs } from "@repo/auth/access-control";
import { deleteDueOrganizations } from "@repo/auth/organizations";
import { purgeExpiredRateLimits } from "@repo/database";
import {
  BACKUP_TIMEOUT_SECONDS,
  createDatabaseBackupJob,
  failStaleBackups,
} from "@repo/database-tools";
import {
  builtInRegistry,
  createAssetReader,
  createFlowRunJob,
  createFlowScheduleJob,
} from "@repo/flows";
import {
  abortAllRuns,
  createFunctionScheduleJob,
  executeFlowAction,
  failInterruptedInstalls,
  failInterruptedRuns,
} from "@repo/functions";
import {
  createLocalJobProvider,
  getJobProviderStatus,
  type JobQueueProvider,
} from "@repo/jobs";
import { keys } from "@repo/jobs/keys";
import { createPgBossJobProvider } from "@repo/jobs/pg-boss";
import { maintainShopifyTokens } from "@repo/shopify/stores";
import { getStorageProvider, organizationObjectPrefix } from "@repo/storage";

let provider: JobQueueProvider | undefined;

/**
 * The process-wide job provider, chosen by `JOBS_PROVIDER`. Created on first
 * use so importing this module never opens a database connection.
 */
export const getJobProvider = (): JobQueueProvider => {
  if (!provider) {
    const env = keys();
    provider =
      env.JOBS_PROVIDER === "pgboss"
        ? createPgBossJobProvider({
            connectionString: env.DATABASE_URL,
            workerEnabled: env.JOBS_WORKER_ENABLED,
          })
        : createLocalJobProvider();
  }
  return provider;
};

/**
 * Registers every background job the API can run. Called once at startup,
 * before the provider starts.
 */
export const registerJobs = (target: JobQueueProvider): void => {
  target.register(
    createFlowRunJob({
      executeFunctionAction: executeFlowAction,
      readAsset: createAssetReader(),
      registry: builtInRegistry,
    })
  );
  target.register({
    ...createFlowScheduleJob(target),
    pollingIntervalSeconds: 10,
  });
  target.register({ ...createDatabaseBackupJob(), pollingIntervalSeconds: 5 });
  target.register({
    ...createFunctionScheduleJob(),
    pollingIntervalSeconds: 10,
  });
  target.register({
    name: SHOPIFY_MAINTENANCE_JOB,
    pollingIntervalSeconds: 60,
    retry: { attempts: 3, delayMs: 60_000 },
    timeoutSeconds: 3600,
    handler: async (_, { signal }) => {
      const counts = await maintainShopifyTokens({ signal });
      if (counts.failed) {
        throw new Error(
          `Shopify token maintenance failed for ${counts.failed} stores. Retry pending renewals.`
        );
      }
    },
  });
  target.register({
    handler: async () => {
      await runOrganizationMaintenance();
    },
    name: ORGANIZATION_MAINTENANCE_JOB,
    pollingIntervalSeconds: 60,
  });
};

export const SHOPIFY_MAINTENANCE_JOB = "shopify.token-maintenance";

export const scheduleShopifyMaintenance = async (target: JobQueueProvider) => {
  if (getJobProviderStatus().mode === "ephemeral") {
    return false;
  }
  await target.schedule({
    cron: "15 3 * * *",
    key: "global",
    name: SHOPIFY_MAINTENANCE_JOB,
    payload: {},
  });
  return true;
};

export const ORGANIZATION_MAINTENANCE_JOB = "organizations.maintenance";

/**
 * Deletes organizations whose deletion date has passed, with their stored
 * files, and audit events past their retention.
 */
export const runOrganizationMaintenance = async (now = new Date()) => {
  const storage = getStorageProvider();
  const [organizations, auditLogs] = await Promise.all([
    deleteDueOrganizations({
      deleteObject: (key) => storage.deleteObject({ key }),
      deleteOrganizationFolder: (organizationId) =>
        storage.deletePrefix({
          prefix: organizationObjectPrefix(organizationId),
        }),
      now,
    }),
    purgeExpiredAuditLogs(now),
    purgeExpiredRateLimits(),
  ]);
  if (organizations.failed.length > 0) {
    console.error("organizations.deletion_failed", {
      organizationIds: organizations.failed,
    });
  }
  return { auditLogs, organizations };
};

/**
 * Runs organization maintenance every hour. Only durable providers keep
 * schedules; with the in-memory one it runs at startup alone.
 */
export const scheduleOrganizationMaintenance = async (
  target: JobQueueProvider
): Promise<boolean> => {
  if (getJobProviderStatus().mode === "ephemeral") {
    return false;
  }
  await target.schedule({
    cron: "0 * * * *",
    key: "global",
    name: ORGANIZATION_MAINTENANCE_JOB,
    payload: {},
  });
  return true;
};

/**
 * Fails backups that cannot finish any more. The in-memory provider loses
 * every job on restart; a durable one has stopped any job past its timeout.
 */
export const failInterruptedDatabaseBackups = (): Promise<number> => {
  const lostEverything = getJobProviderStatus().mode === "ephemeral";
  return failStaleBackups(
    new Date(Date.now() - (lostEverything ? 0 : BACKUP_TIMEOUT_SECONDS * 1000))
  );
};

/**
 * Fails function runs that a stopped process left queued or running, and
 * package installs it left in progress. Both are driven from this process,
 * so after a restart none of them can finish. Returns the number of runs.
 */
export const failInterruptedFunctionRuns = async (): Promise<number> => {
  const [runs] = await Promise.all([
    failInterruptedRuns(),
    failInterruptedInstalls(),
  ]);
  return runs;
};

/** Cuts the streams of running function runs when the server stops. */
export const abortFunctionRuns = (): void => abortAllRuns();
