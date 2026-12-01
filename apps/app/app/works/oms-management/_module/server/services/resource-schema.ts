import { z } from "zod";

const httpsResourceUrl = z
  .string()
  .url()
  .refine((value) => {
    if (!URL.canParse(value)) {
      return false;
    }
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  });
export const storageSchema = z
  .object({
    bucket: z.string().min(1),
    credentials: z
      .object({
        accessKeyId: z.string().min(1),
        secretAccessKey: z.string().min(1),
        sessionToken: z.string().min(1).optional(),
      })
      .strict()
      .optional(),
    endpoint: httpsResourceUrl.optional(),
    forcePathStyle: z.boolean().default(false),
    prefix: z
      .string()
      .min(1)
      .transform((value) => value.replace(/^\/+|\/+$/g, ""))
      .refine(Boolean),
    region: z.string().min(1),
  })
  .strict();
export const resourcesSchema = z
  .object({
    encryptionKey: z.string().min(1).optional(),
    storage: storageSchema.optional(),
  })
  .strict();
export type DirectResources = z.infer<typeof resourcesSchema>;
export type DirectStorage = z.infer<typeof storageSchema>;
