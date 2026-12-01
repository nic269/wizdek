import { describe, expect, it } from "vitest";
import { readSnapshot } from "../../server/audit/backups";
import { databaseFingerprint, fingerprint } from "../../server/oms-api/client";
import type { Connection } from "../../server/profiles/schema";

import type { ControlStore } from "../../server/storage/control-store";

const connection: Connection = {
  accountIds: [],
  api: null,
  database: {
    host: "db.example.test",
    name: "staging",
    password: "",
    port: 5432,
    tls: true,
    user: "reader",
  },
  globalDiagnostics: true,
};
const identity = "2c878880-ec61-43d9-a857-1ee32038a3fd";
describe("encrypted operation snapshots", () => {
  it("does not restore snapshots into a replacement DB at the same coordinates", () => {
    const snapshot = {
      databaseIdentity: identity,
      snapshot: { before: "old-database" },
    };
    const store = {
      db: {
        prepare: () => ({
          get: () => ({
            checksum: fingerprint(snapshot),
            ciphertext: "fixture",
            target_fingerprint: databaseFingerprint(connection),
          }),
        }),
      },
      vault: { open: () => snapshot },
    } as unknown as ControlStore;
    expect(readSnapshot(store, "operation", connection, identity)).toEqual({
      before: "old-database",
    });
    expect(() =>
      readSnapshot(
        store,
        "operation",
        connection,
        "66c76f6e-79ec-43ae-8f9f-a5a08dfd056d"
      )
    ).toThrow();
    expect(() => readSnapshot(store, "operation", connection)).toThrow();
  });
});
