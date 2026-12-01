import { invariant } from "../errors";
import { databaseFingerprint, fingerprint } from "../oms-api/client";
import type { Connection } from "../profiles/schema";
import type { ControlStore } from "../storage/control-store";
export function persistSnapshot(
  store: ControlStore,
  id: string,
  connection: Connection,
  databaseIdentity: string | null,
  snapshot: unknown
) {
  const normalized = JSON.parse(
    JSON.stringify({
      databaseIdentity,
      snapshot,
    })
  );
  const checksum = fingerprint(normalized);
  const ciphertext = store.vault.seal(normalized, `backup:${id}`);
  invariant(
    fingerprint(store.vault.open(ciphertext, `backup:${id}`)) === checksum,
    "backup_invalid",
    "The encrypted before-snapshot could not be verified.",
    503
  );
  const now = new Date().toISOString();
  store.db.prepare("INSERT INTO backup_evidence VALUES(?,?,?,?,?,?,?)").run(
    id,
    databaseFingerprint(connection),
    "", // Legacy NOT NULL column for an external backup reference.
    checksum,
    ciphertext,
    now,
    ""
  );
}
export function snapshotEnvelope<T>(
  store: ControlStore,
  id: string,
  connection: Connection
) {
  const row = store.db
    .prepare("SELECT * FROM backup_evidence WHERE operation_id=?")
    .get(id) as
    | { target_fingerprint: string; checksum: string; ciphertext: string }
    | undefined;
  invariant(
    row && row.target_fingerprint === databaseFingerprint(connection),
    "backup_missing",
    "The operation has no matching before-snapshot.",
    409
  );
  const snapshot = store.vault.open<{
    databaseIdentity: string | null;
    snapshot: T;
  }>(row.ciphertext, `backup:${id}`);
  invariant(
    fingerprint(snapshot) === row.checksum,
    "backup_invalid",
    "The before-snapshot checksum does not match.",
    409
  );
  return snapshot;
}
export function readSnapshot<T>(
  store: ControlStore,
  id: string,
  connection: Connection,
  expectedDatabaseIdentity?: string | null
): T {
  const snapshot = snapshotEnvelope<T>(store, id, connection);
  const expected =
    expectedDatabaseIdentity === undefined
      ? connection.api?.databaseIdentity
      : expectedDatabaseIdentity;
  invariant(
    snapshot.databaseIdentity === expected,
    "backup_target_changed",
    "The snapshot belongs to a different database identity.",
    409
  );
  return snapshot.snapshot;
}
