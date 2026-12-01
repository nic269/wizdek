import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { z } from "zod";
import type { Config } from "./config";
import { invariant } from "./errors";
import {
  type DirectResources,
  resourcesSchema,
  storageSchema,
} from "./services/resource-schema";
import { type ControlStore, controlStore } from "./storage/control-store";

function metadata(store: ControlStore, key: string) {
  const row = store.db
    .prepare("SELECT value FROM metadata WHERE key=?")
    .get(key);
  return row ? String(row.value) : undefined;
}
function put(
  store: ControlStore,
  key: string,
  value: string,
  onlyIfMissing: boolean
) {
  store.db
    .prepare(
      onlyIfMissing
        ? "INSERT OR IGNORE INTO metadata(key,value) VALUES(?,?)"
        : "INSERT INTO metadata(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value"
    )
    .run(key, value);
}
function resourceKey(fingerprint: string) {
  return `resources:${fingerprint}`;
}
function writesKey(profileId: string, fingerprint: string) {
  return `writes:${profileId}:${fingerprint}`;
}
export function setWritesAllowed(
  store: ControlStore,
  profileId: string,
  fingerprint: string,
  enabled: boolean,
  onlyIfMissing = false
) {
  put(
    store,
    writesKey(profileId, fingerprint),
    enabled ? "1" : "0",
    onlyIfMissing
  );
}
export function writesAllowed(
  config: Config,
  profileId: string,
  fingerprint: string
) {
  return writesAllowedInStore(controlStore(config), profileId, fingerprint);
}
export function writesAllowedInStore(
  store: ControlStore,
  profileId: string,
  fingerprint: string
) {
  return metadata(store, writesKey(profileId, fingerprint)) === "1";
}
export function writeResources(
  store: ControlStore,
  fingerprint: string,
  resources: DirectResources,
  onlyIfMissing = false
) {
  const key = resourceKey(fingerprint);
  put(
    store,
    key,
    store.vault.seal(resourcesSchema.parse(resources), key),
    onlyIfMissing
  );
}
function openResources(
  store: ControlStore,
  fingerprint: string,
  ciphertext?: string
) {
  return ciphertext
    ? resourcesSchema.parse(
        store.vault.open(ciphertext, resourceKey(fingerprint))
      )
    : {};
}
export function readResources(
  config: Config,
  fingerprint: string
): DirectResources {
  const store = controlStore(config);
  return openResources(
    store,
    fingerprint,
    metadata(store, resourceKey(fingerprint))
  );
}
export function readSettings(
  config: Config,
  profileId: string,
  fingerprint: string
) {
  const store = controlStore(config);
  const encrypted = metadata(store, resourceKey(fingerprint));
  const resources = openResources(store, fingerprint, encrypted);
  const writable = writesAllowed(config, profileId, fingerprint);
  const version = createHash("sha256")
    .update(JSON.stringify([encrypted, writable]))
    .digest("hex");
  const { storage } = resources;
  return {
    controlPath: resolve(config.controlPath),
    hasEncryptionKey: Boolean(resources.encryptionKey),
    storage: storage
      ? {
          bucket: storage.bucket,
          endpoint: storage.endpoint ?? "",
          forcePathStyle: storage.forcePathStyle,
          hasCredentials: Boolean(storage.credentials),
          prefix: storage.prefix,
          region: storage.region,
        }
      : null,
    version,
    writable,
  };
}
export type ManagementSettings = ReturnType<typeof readSettings>;
export const updateSchema = z.discriminatedUnion("section", [
  z.object({ enabled: z.boolean(), section: z.literal("writes") }).strict(),
  z
    .object({
      key: z.string().min(1).max(4096).nullable(),
      section: z.literal("key"),
    })
    .strict(),
  z
    .object({
      section: z.literal("storage"),
      storage: storageSchema
        .omit({ credentials: true })
        .extend({
          credentials: storageSchema.shape.credentials.nullable(),
        })
        .nullable(),
    })
    .strict(),
]);
export function updateSettings(
  config: Config,
  profileId: string,
  fingerprint: string,
  expectedVersion: string,
  update: z.infer<typeof updateSchema>
) {
  const store = controlStore(config);
  invariant(
    readSettings(config, profileId, fingerprint).version === expectedVersion,
    "settings_conflict",
    "Settings changed. Reload before saving.",
    409
  );
  if (update.section === "writes") {
    setWritesAllowed(store, profileId, fingerprint, update.enabled);
    return;
  }
  const resources = readResources(config, fingerprint);
  if (update.section === "key") {
    resources.encryptionKey = update.key ?? undefined;
  } else if (update.storage === null) {
    resources.storage = undefined;
  } else {
    const { credentials, ...location } = update.storage;
    if (credentials === undefined && resources.storage?.credentials) {
      invariant(
        location.endpoint === resources.storage.endpoint,
        "storage_credentials_required",
        "Replace or clear credentials when changing the storage endpoint.",
        400
      );
    }
    const nextCredentials =
      credentials === undefined ? resources.storage?.credentials : credentials;
    resources.storage = {
      ...location,
      ...(nextCredentials ? { credentials: nextCredentials } : {}),
    };
  }
  writeResources(store, fingerprint, resources);
}
