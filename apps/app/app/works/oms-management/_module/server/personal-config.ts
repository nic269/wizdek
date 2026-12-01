import type { SafetyClass } from "../lib/contracts";
import { invariant } from "./errors";
import { fingerprint } from "./oms-api/client";
import type { Connection } from "./profiles/schema";
import type { ControlStore } from "./storage/control-store";

export function getOwner(store: ControlStore): string | null {
  const row = store.db
    .prepare("SELECT value FROM metadata WHERE key='owner_id'")
    .get();
  return typeof row?.value === "string" ? row.value : null;
}

export function setOwner(store: ControlStore, id: string) {
  invariant(
    id.length > 0 && id === id.trim(),
    "owner_invalid",
    "Enter a Wizdek user ID."
  );
  store.db
    .prepare("INSERT OR IGNORE INTO metadata(key,value) VALUES('owner_id',?)")
    .run(id);
  invariant(
    getOwner(store) === id,
    "owner_conflict",
    "A different Wizdek owner is already configured.",
    409
  );
}

export interface Binding {
  apiOrigin?: string | null | undefined;
  database: string;
  databaseIdentity?: string | null | undefined;
  deploymentId?: string | null | undefined;
  host: string;
  port: number;
  safetyClass: SafetyClass;
}

export function targetBindings(store: ControlStore): Binding[] {
  return store.db
    .prepare(
      "SELECT value FROM metadata WHERE key GLOB 'binding:*' ORDER BY key"
    )
    .all()
    .map((row) => JSON.parse(String(row.value)) as Binding);
}

// Keep historical production coordinates and markers, including earlier aliases.
export function rememberBinding(store: ControlStore, binding: Binding) {
  const normalized = {
    apiOrigin: binding.apiOrigin ?? null,
    database: binding.database,
    databaseIdentity: binding.databaseIdentity ?? null,
    deploymentId: binding.deploymentId ?? null,
    host: binding.host.toLowerCase(),
    port: binding.port,
    safetyClass: binding.safetyClass,
  };
  store.db
    .prepare("INSERT OR IGNORE INTO metadata(key,value) VALUES(?,?)")
    .run(`binding:${fingerprint(normalized)}`, JSON.stringify(normalized));
}

function sameDatabase(binding: Binding, connection: Connection) {
  return (
    binding.host === connection.database.host.toLowerCase() &&
    binding.port === connection.database.port &&
    binding.database === connection.database.name
  );
}

export function assertKnownIdentity(
  store: ControlStore,
  connection: Connection,
  identity: string | null | undefined
) {
  invariant(
    !targetBindings(store).some(
      (binding) =>
        sameDatabase(binding, connection) &&
        binding.databaseIdentity &&
        binding.databaseIdentity !== identity
    ),
    "binding_mismatch",
    "The database identity at this address has changed.",
    409
  );
}

export function knownProduction(
  store: ControlStore,
  connection: Connection,
  databaseIdentity?: string | null
) {
  return targetBindings(store).some(
    (binding) =>
      binding.safetyClass === "production" &&
      (sameDatabase(binding, connection) ||
        (Boolean(databaseIdentity) &&
          databaseIdentity === binding.databaseIdentity) ||
        (Boolean(connection.api) &&
          connection.api?.origin === binding.apiOrigin))
  );
}
