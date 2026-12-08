import { z } from "zod";
export const policyVersion = z.string().regex(/^[a-f0-9]{64}$/);
export const policyState = z.object({
  applied: z.boolean(),
  exceptions: z.string(),
  ips: z.string(),
  version: policyVersion,
});
export type AccessPolicy = z.infer<typeof policyState>;
