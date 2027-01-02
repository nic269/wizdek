import { prisma } from "./client";

// All API windows are shorter than a day. Let active requests keep their locks.
export function purgeExpiredRateLimits() {
  return prisma.$executeRaw`
    DELETE FROM api_rate_limit WHERE key IN (
      SELECT key FROM api_rate_limit
      WHERE "windowStartedAt" < NOW() - interval '1 day'
      ORDER BY "windowStartedAt", key LIMIT 500 FOR UPDATE SKIP LOCKED
    )
  `;
}
