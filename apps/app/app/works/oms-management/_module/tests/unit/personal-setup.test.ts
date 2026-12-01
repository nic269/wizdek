import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { databaseFingerprint } from "../../server/oms-api/client";
import { getOwner } from "../../server/personal-config";
import type { Connection } from "../../server/profiles/schema";
import { ControlStore } from "../../server/storage/control-store";

it("imports into the selected database atomically, without printing secrets or overwriting later settings", () => {
  const root = mkdtempSync(join(tmpdir(), "oms-import-test-"));
  const path = join(root, "control.sqlite");
  const key = Buffer.alloc(32, 41).toString("base64");
  const connection: Connection = {
    accountIds: [],
    api: null,
    database: {
      host: "example.test",
      name: "oms",
      password: "fixture-password",
      port: 5432,
      tls: true,
      user: "fixture",
    },
    globalDiagnostics: true,
  };
  const target = databaseFingerprint(connection);
  const script = resolve(
    "app/works/oms-management/_module/scripts/personal-setup.ts"
  );
  const legacy: Record<string, string> = {
    OMS_ACCESS_POLICY_JSON: "[]",
    OMS_ALLOWED_WIZDEK_USER_IDS: "fixture-owner",
    OMS_BACKUP_EVIDENCE_JSON: "{}",
    OMS_CONTROL_DB_PATH: path,
    OMS_DIRECT_RESOURCES_JSON: JSON.stringify({
      [target]: { encryptionKey: "fixture-secret" },
    }),
    OMS_PROFILE_ENCRYPTION_KEY: key,
    OMS_PROFILE_SCOPES_JSON: JSON.stringify({
      staging: { accountIds: [], globalDiagnostics: true },
    }),
    OMS_TARGET_BINDINGS_JSON: "[]",
    OMS_WRITES_ENABLED: "true",
  };
  const run = (args: string[], overrides: Record<string, string> = {}) =>
    spawnSync(
      process.execPath,
      ["--import", "tsx", script, "--import-legacy", ...args],
      { encoding: "utf8", env: { ...process.env, ...legacy, ...overrides } }
    );
  let store: ControlStore | undefined;
  try {
    store = new ControlStore(path, key);
    store.db
      .prepare(
        "INSERT INTO profiles(id,revision,name,safety_class,updated_at) VALUES('stage',1,'Stage','staging','now')"
      )
      .run();
    const sealed = store.vault.seal(
      { compatibility: null, connection },
      "profile:stage:1"
    );
    store.db
      .prepare(
        "INSERT INTO revisions(profile_id,revision,ciphertext,created_at) VALUES('stage',1,?,'now')"
      )
      .run(sealed);
    store.close();
    store = undefined;
    expect(run(["--dry-run"]).status).toBe(0);
    const bad = run([], {
      OMS_DIRECT_RESOURCES_JSON: JSON.stringify({
        ["a".repeat(64)]: { encryptionKey: "fixture-secret" },
      }),
    });
    expect(bad.status).toBe(1);
    expect(bad.stderr).not.toContain("fixture-secret");
    store = new ControlStore(path, key);
    expect(getOwner(store)).toBeNull();
    expect(
      store.db.prepare("SELECT 1 FROM metadata WHERE key LIKE 'writes:%'").get()
    ).toBeUndefined();
    store.close();
    store = undefined;
    const imported = run([]);
    expect(imported.status, imported.stderr).toBe(0);
    expect(imported.stdout).not.toContain("fixture-secret");
    store = new ControlStore(path, key);
    expect(getOwner(store)).toBe("fixture-owner");
    expect(
      store.db.prepare("SELECT ciphertext FROM revisions").get()?.ciphertext
    ).toBe(sealed);
    const resourceKey = `resources:${target}`;
    const cipher = String(
      store.db
        .prepare("SELECT value FROM metadata WHERE key=?")
        .get(resourceKey)?.value
    );
    expect(cipher).not.toContain("fixture-secret");
    expect(store.vault.open(cipher, resourceKey)).toEqual({
      encryptionKey: "fixture-secret",
    });
    store.db.prepare("DELETE FROM metadata WHERE key=?").run(resourceKey);
    store.close();
    store = undefined;
    expect(run([]).stdout).toContain("already imported");
    store = new ControlStore(path, key);
    expect(
      store.db.prepare("SELECT 1 FROM metadata WHERE key=?").get(resourceKey)
    ).toBeUndefined();
  } finally {
    store?.close();
    rmSync(root, { force: true, recursive: true });
  }
});
