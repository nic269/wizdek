import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    runtimeEnv: process.env,
    server: {
      DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).optional(),
      DATABASE_SLOW_MS: z.coerce.number().int().positive().default(500),
      DATABASE_URL: z.string().url(),
    },
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
  });
