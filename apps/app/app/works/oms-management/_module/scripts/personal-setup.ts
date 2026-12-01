import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { z } from "zod";
import { capabilitySchema, type SafetyClass } from "../lib/contracts";
import { databaseFingerprint } from "../server/oms-api/client";
import {
  assertKnownIdentity,
  getOwner,
  knownProduction,
  rememberBinding,
  setOwner,
} from "../server/personal-config";
import type { Revision } from "../server/profiles/repository";
import { resourcesSchema } from "../server/services/resource-schema";
import { setWritesAllowed, writeResources } from "../server/settings";
import { ControlStore } from "../server/storage/control-store";

const operatorId = z.string().trim().min(1).max(128);
const policySchema = z.array(
  z.object({
    capabilities: z.array(capabilitySchema),
    profiles: z.array(z.string()).min(1),
    userId: operatorId,
  })
);
const bindingsSchema = z.array(
  z.object({
    apiOrigin: z.string().url(),
    database: z.string().min(1),
    databaseIdentity: z.string().uuid(),
    deploymentId: z.string().min(1),
    host: z.string().min(1),
    port: z.number().int().positive().max(65_535),
    safetyClass: z.enum(["staging", "production"]),
  })
);
const resourcesByTarget = z.record(
  z.string().regex(/^[a-f0-9]{64}$/),
  resourcesSchema
);
const scopeSchema = z.record(
  z.string(),
  z.object({
    accountIds: z.array(z.string()),
    globalDiagnostics: z.boolean(),
  })
);
const evidenceSchema = z.record(
  z.string(),
  z.object({
    backupReference: z.string().min(1),
    databaseFingerprint: z.string(),
    databaseIdentity: z.string(),
    expiresAt: z.string().datetime(),
    restoreVerifiedAt: z.string().datetime(),
  })
);
function legacy<T>(name: string, schema: z.ZodType<T>, fallback: string): T {
  try {
    return schema.parse(JSON.parse(process.env[name] || fallback));
  } catch {
    throw new Error(
      `Invalid legacy setting ${name}. Fix its format before importing.`
    );
  }
}
function fail(message: string): never {
  throw new Error(message);
}

function selectOwner(
  requested: string | null,
  policy: z.infer<typeof policySchema>,
  importing: boolean
) {
  const candidates = new Set(policy.map((rule) => rule.userId));
  if (importing) {
    for (const id of (process.env.OMS_ALLOWED_WIZDEK_USER_IDS ?? "").split(
      ","
    )) {
      if (id.trim()) {
        candidates.add(id.trim());
      }
    }
  }
  const selected =
    requested ?? (candidates.size === 1 ? [...candidates][0] : undefined);
  if (!(selected && operatorId.safeParse(selected).success)) {
    fail("Specify exactly one stable Wizdek user ID with --owner <id>.");
  }
  if (importing && !candidates.has(selected)) {
    fail(
      "The selected owner must be a member of the legacy allowlist or access policy."
    );
  }
  return selected;
}
interface ProfileRow {
  ciphertext: string;
  enabled: number;
  id: string;
  revision: number;
  safety_class: SafetyClass;
}
function checkScope(
  row: ProfileRow,
  safetyClass: SafetyClass,
  connection: Revision["connection"],
  scopes: z.infer<typeof scopeSchema>
) {
  const production = safetyClass === "production";
  const ceiling = scopes[row.id] ?? scopes[safetyClass];
  const ceilings = production ? [ceiling, scopes.production] : [ceiling];
  if (
    row.enabled &&
    !ceilings.every(
      (c) =>
        c &&
        (!connection.globalDiagnostics || c.globalDiagnostics) &&
        connection.accountIds.every((id) => c.accountIds.includes(id))
    )
  ) {
    fail(
      `Profile ${row.id} exceeds its legacy scope. Reconcile its scope before importing.`
    );
  }
}
function previousWritesEnabled(
  row: ProfileRow,
  safetyClass: SafetyClass,
  fingerprint: string,
  identity: string | null | undefined,
  selected: string,
  policy: z.infer<typeof policySchema>,
  evidence: z.infer<typeof evidenceSchema>
) {
  const production = safetyClass === "production";
  const caps = new Set(
    policy
      .filter(
        (r) =>
          r.userId === selected &&
          (!production ||
            r.profiles.includes("production") ||
            r.profiles.includes("*")) &&
          r.profiles.some((p) => p === "*" || p === row.id || p === safetyClass)
      )
      .flatMap((r) => r.capabilities)
  );
  // An expired or missing legacy gate must not silently turn on previously disabled writes.
  // Owners can enable writes in Settings after cutover without entering backup information.
  const old = evidence[row.id];
  return Boolean(
    row.enabled &&
      process.env.OMS_WRITES_ENABLED === "true" &&
      caps.has("commands") &&
      caps.has("settings:write") &&
      old &&
      identity &&
      old.databaseIdentity === identity &&
      old.databaseFingerprint === fingerprint &&
      Date.parse(old.restoreVerifiedAt) <= Date.now() &&
      Date.parse(old.expiresAt) > Date.now()
  );
}
function loadProfilesAndBindings(store: ControlStore) {
  const rows = store.db
    .prepare(
      "SELECT p.id,p.safety_class,p.revision,p.enabled,r.ciphertext FROM profiles p LEFT JOIN revisions r ON r.profile_id=p.id AND r.revision=p.revision"
    )
    .all() as unknown as ProfileRow[];
  const revisions = rows.map((row) => ({
    row,
    ...store.vault.open<Revision>(
      row.ciphertext,
      `profile:${row.id}:${row.revision}`
    ),
  }));
  for (const { row, connection, compatibility } of revisions) {
    const db = connection.database;
    const identity =
      compatibility?.databaseIdentity ?? connection.api?.databaseIdentity;
    if (identity) {
      assertKnownIdentity(store, connection, identity);
    }
    if (compatibility || row.safety_class === "production") {
      rememberBinding(store, {
        apiOrigin: connection.api?.origin,
        database: db.name,
        databaseIdentity: identity,
        deploymentId: connection.api?.deploymentId,
        host: db.host,
        port: db.port,
        safetyClass: row.safety_class,
      });
    }
  }
  return revisions;
}
function configure(
  store: ControlStore,
  explicitOwner: string | undefined,
  importing: boolean
) {
  const owner = getOwner(store);
  if (owner && explicitOwner && owner !== explicitOwner) {
    fail("Control DB already belongs to another owner.");
  }
  if (
    importing &&
    store.db
      .prepare("SELECT 1 FROM metadata WHERE key='personal-import-v1'")
      .get()
  ) {
    return { owner, result: "already imported" };
  }
  const policy = importing
    ? legacy("OMS_ACCESS_POLICY_JSON", policySchema, "[]")
    : [];
  const selected = selectOwner(explicitOwner ?? owner, policy, importing);
  setOwner(store, selected);
  if (!importing) {
    return { owner: selected, result: "owner configured" };
  }
  const bindings = legacy("OMS_TARGET_BINDINGS_JSON", bindingsSchema, "[]");
  const resources = legacy(
    "OMS_DIRECT_RESOURCES_JSON",
    resourcesByTarget,
    "{}"
  );
  const scopes = legacy("OMS_PROFILE_SCOPES_JSON", scopeSchema, "{}");
  const evidence = legacy("OMS_BACKUP_EVIDENCE_JSON", evidenceSchema, "{}");
  const pending = store.db
    .prepare(
      "SELECT COUNT(*) AS n FROM operations WHERE state IN ('accepted','running','unknown')"
    )
    .get()?.n;
  if (Number(pending) > 0) {
    fail(
      "Reconcile accepted, running or unknown operations on the existing installation before importing."
    );
  }
  for (const binding of bindings) {
    rememberBinding(store, binding);
  }

  const revisions = loadProfilesAndBindings(store);
  const writable: string[] = [];
  const targets = new Set<string>();
  for (const { row, connection, compatibility } of revisions) {
    const fingerprint = databaseFingerprint(connection);
    const identity =
      compatibility?.databaseIdentity ?? connection.api?.databaseIdentity;
    const safetyClass = knownProduction(store, connection, identity)
      ? "production"
      : row.safety_class;
    if (row.safety_class !== safetyClass) {
      store.db
        .prepare("UPDATE profiles SET safety_class=? WHERE id=?")
        .run(safetyClass, row.id);
    }
    targets.add(fingerprint);
    checkScope(row, safetyClass, connection, scopes);
    const enabled = previousWritesEnabled(
      row,
      safetyClass,
      fingerprint,
      identity,
      selected,
      policy,
      evidence
    );
    setWritesAllowed(store, row.id, fingerprint, enabled, true);
    if (enabled) {
      writable.push(row.id);
    }
  }
  for (const [fingerprint, value] of Object.entries(resources)) {
    if (!targets.has(fingerprint)) {
      fail(
        `Resource fingerprint ${fingerprint} has no matching saved profile. Check the selected control DB before importing.`
      );
    }
    writeResources(store, fingerprint, value, true);
  }
  store.db
    .prepare("INSERT INTO metadata(key,value) VALUES('personal-import-v1',?)")
    .run(new Date().toISOString());
  return {
    bindings: bindings.length,
    owner: selected,
    profiles: revisions.length,
    resourceTargets: Object.keys(resources).length,
    result: "legacy settings imported",
    writableProfiles: writable,
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean" },
      "import-legacy": { type: "boolean" },
      owner: { type: "string" },
    },
  });
  const path = resolve(
    process.env.OMS_CONTROL_DB_PATH || ".data/oms-management/control.sqlite"
  );
  const key = process.env.OMS_PROFILE_ENCRYPTION_KEY ?? "";
  if (values["import-legacy"] && !existsSync(path)) {
    fail(
      "Cannot import without the existing control DB. Check OMS_CONTROL_DB_PATH."
    );
  }
  const scratch = values["dry-run"]
    ? mkdtempSync(join(tmpdir(), "wizdek-oms-setup-"))
    : undefined;
  try {
    const target = scratch ? join(scratch, "control.sqlite") : path;
    if (scratch && existsSync(path)) {
      const source = new DatabaseSync(path, { readOnly: true });
      try {
        await backup(source, target);
      } finally {
        source.close();
      }
    }
    const store = new ControlStore(target, key);
    try {
      const result = store.transaction(() =>
        configure(store, values.owner?.trim(), Boolean(values["import-legacy"]))
      );
      console.log(
        JSON.stringify(
          { controlPath: path, dryRun: Boolean(scratch), ...result },
          null,
          2
        )
      );
    } finally {
      store.close();
    }
  } finally {
    if (scratch) {
      rmSync(scratch, { force: true, recursive: true });
    }
  }
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "OMS setup failed.");
  process.exitCode = 1;
});
