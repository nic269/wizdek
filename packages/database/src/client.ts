import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@prisma/client";
import { keys } from "./keys";

import { queryLabels, sampleLoopDelay } from "./query-diagnostics";

class DatabaseAdapter extends PrismaPg {
  pool?: { totalCount: number; idleCount: number; waitingCount: number };
  override async connect() {
    const driver = await super.connect();
    this.pool = driver.underlyingDriver();
    return driver;
  }
}

const env = keys();
const adapter = new DatabaseAdapter({
  connectionString: env.DATABASE_URL,
  ...(env.DATABASE_POOL_MAX ? { max: env.DATABASE_POOL_MAX } : {}),
});

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createClient(): PrismaClient {
  const client = new PrismaClient({
    adapter,
    log: ["error", { emit: "event", level: "query" }],
  });
  const loopDelay = sampleLoopDelay();
  const models = new Map(
    Prisma.dmmf.datamodel.models.map((model) => [
      model.dbName ?? model.name,
      model.name,
    ])
  );
  client.$on("query", ({ duration, query }) => {
    if (duration >= (env.DATABASE_SLOW_MS ?? 500)) {
      console.warn(
        JSON.stringify({
          message: "database.slow_query",
          level: "warn",
          durationMs: duration,
          ...queryLabels(query, models),
          eventLoopDelayMs: loopDelay(),
          poolWaiting: adapter.pool?.waitingCount,
          poolIdle: adapter.pool?.idleCount,
          poolTotal: adapter.pool?.totalCount,
          timestamp: new Date().toISOString(),
        })
      );
    }
  });
  return client;
}

export const prisma = globalForPrisma.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export { Prisma, PrismaClient } from "@prisma/client";
