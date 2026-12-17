import { serve } from "@hono/node-server";
import { createApiApp, createFunctionRuntimeApp } from "@repo/api/app";
import { assertApiProviderConfiguration } from "@repo/api/health";
import {
  abortFunctionRuns,
  failInterruptedDatabaseBackups,
  failInterruptedFunctionRuns,
  getJobProvider,
  registerJobs,
  runOrganizationMaintenance,
  scheduleOrganizationMaintenance,
  scheduleShopifyMaintenance,
} from "@repo/api/jobs";
import { assertProductionAuthSecret } from "@repo/auth/keys";
import { env } from "../env";

assertProductionAuthSecret();
assertApiProviderConfiguration();
const app = createApiApp();
const configuredPort =
  process.env.PORT ??
  new URL(env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002").port;
const port = Number(configuredPort || 3002);
const runtimePort = env.FUNCTIONS_RUNTIME_PORT;

const main = async () => {
  const jobs = getJobProvider();
  registerJobs(jobs);
  await jobs.start();
  await failInterruptedDatabaseBackups().catch((error: unknown) => {
    console.error("database_backups.sweep_failed", error);
  });
  await failInterruptedFunctionRuns().catch((error: unknown) => {
    console.error("function_runs.sweep_failed", error);
  });
  await scheduleShopifyMaintenance(jobs).catch((error: unknown) => {
    console.error("shopify.maintenance_schedule_failed", error);
  });
  await scheduleOrganizationMaintenance(jobs).catch((error: unknown) => {
    console.error("organizations.maintenance_schedule_failed", error);
  });
  await runOrganizationMaintenance().catch((error: unknown) => {
    console.error("organizations.maintenance_failed", error);
  });

  const server = serve({ fetch: app.fetch, hostname: "0.0.0.0", port });
  console.log(`API listening on http://localhost:${port}`);
  // Functions' helpers call this port from the sandbox; it serves nothing
  // else, so it can be published to the runner alone.
  const runtimeServer = serve({
    fetch: createFunctionRuntimeApp().fetch,
    hostname: "0.0.0.0",
    port: runtimePort,
  });
  console.log(`Function runtime listening on port ${runtimePort}`);

  let shuttingDown = false;
  const shutdown = async (signal: NodeJS.Signals) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}; stopping jobs and the API.`);
    abortFunctionRuns();
    // Running handlers see their signal abort and get time to checkpoint.
    await jobs.stop().catch((error: unknown) => {
      console.error("jobs.stop_failed", error);
    });
    runtimeServer.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
};

main().catch((error: unknown) => {
  console.error("api.startup_failed", error);
  process.exit(1);
});
