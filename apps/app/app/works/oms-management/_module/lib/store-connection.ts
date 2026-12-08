import { z } from "zod";
export const domain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{0,62}\.myshopify\.com$/);
const fields = z.object({
  name: z.string().trim().min(1).max(255),
  orderPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]*$/)
    .max(64),
  webhookSignature: z.string().trim().max(4096).optional(),
});
const strategy = z.discriminatedUnion("method", [
  z.object({ method: z.literal("keep") }),
  z.object({ method: z.literal("hub") }),
  z.object({
    method: z.literal("token"),
    accessToken: z.string().trim().min(1).max(8192),
  }),
  z.object({
    method: z.enum(["exchange", "custom"]),
    clientId: z.string().trim().min(1).max(255),
    clientSecret: z.string().trim().min(1).max(4096),
  }),
]);
export type ConnectionStrategy = z.infer<typeof strategy>;
function buildStoreForm(create: boolean) {
  const target = create
    ? z.object({ shopDomain: domain })
    : z.object({ storeId: z.string().min(1).max(128) });
  return fields
    .and(strategy)
    .and(target)
    .refine((p) => !create || p.method !== "keep");
}

const createForm = buildStoreForm(true);
const editForm = buildStoreForm(false);
export const storeForm = (create: boolean) => (create ? createForm : editForm);
