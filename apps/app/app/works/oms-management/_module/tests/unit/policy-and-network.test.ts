import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Config } from "../../server/config";
import {
  capabilitiesFor,
  requireCapability,
} from "../../server/identity/access-policy";
import { getOwner, setOwner } from "../../server/personal-config";
import {
  forbiddenAddress,
  validateNetwork,
} from "../../server/profiles/network-policy";
import type { Connection } from "../../server/profiles/schema";
import { ControlStore } from "../../server/storage/control-store";

const actor = {
  email: "operator@example.com",
  id: "operator-1",
  name: "Operator",
};
const config = {
  allowLoopback: true,
  apiOrigins: new Set(["http://127.0.0.1:4011"]),
  controlPath: ".data/test/control.sqlite",
  dbHosts: new Set(["127.0.0.1"]),
  dbPorts: new Set([5432]),
  encryptionKey: Buffer.alloc(32).toString("base64"),
  identityOrigin: "http://127.0.0.1:3002",
  poolLimit: 1,
  publicOrigin: "http://127.0.0.1:4010",
} as Config;

const connection: Connection = {
  accountIds: [],
  api: null,
  database: {
    host: "127.0.0.1",
    name: "oms",
    password: "test-only",
    port: 5432,
    tls: false,
    user: "diagnostic",
  },
  globalDiagnostics: false,
};

describe("personal owner", () => {
  it("starts closed, grants only the configured owner and preserves that assignment", () => {
    const root = mkdtempSync(join(tmpdir(), "oms-owner-"));
    const store = new ControlStore(
      join(root, "control.sqlite"),
      config.encryptionKey
    );
    try {
      expect(getOwner(store)).toBeNull();
      expect(capabilitiesFor(actor, store)).toEqual([]);
      setOwner(store, actor.id);
      setOwner(store, actor.id);
      expect(capabilitiesFor(actor, store)).toEqual([
        "read",
        "profiles:edit",
        "settings:write",
        "commands",
        "secrets:reveal",
      ]);
      expect(() => setOwner(store, "other")).toThrowError(
        expect.objectContaining({ code: "owner_conflict" })
      );
      expect(() =>
        requireCapability({ ...actor, id: "other" }, "read", store)
      ).toThrowError(expect.objectContaining({ status: 403 }));
    } finally {
      store.close();
      rmSync(root, { force: true, recursive: true });
    }
  });
});

describe("network policy", () => {
  it("accepts operator-supplied hosts and ports when optional allowlists are empty", async () => {
    await expect(
      validateNetwork(
        { ...connection, database: { ...connection.database, port: 5433 } },
        { ...config, dbHosts: new Set(), dbPorts: new Set() }
      )
    ).resolves.toMatchObject({ db: { address: "127.0.0.1" } });
  });
  it.each([
    ["127.0.0.1", false, true],
    ["127.0.0.1", true, false],
    ["169.254.169.254", true, true],
    ["::ffff:127.0.0.1", true, true],
    ["2001:db8::1", false, false],
    ["8.8.8.8", false, false],
  ])(
    "classifies %s with allowLoopback=%s",
    (address, allowLoopback, expected) => {
      expect(forbiddenAddress(address, allowLoopback)).toBe(expected);
    }
  );

  it("accepts an explicitly allowlisted loopback database in local mode", async () => {
    await expect(validateNetwork(connection, config)).resolves.toEqual({
      api: null,
      db: { address: "127.0.0.1", family: 4 },
    });
  });

  it("rejects a database host outside the operator allowlist", async () => {
    await expect(
      validateNetwork(
        {
          ...connection,
          database: { ...connection.database, host: "8.8.8.8" },
        },
        config
      )
    ).rejects.toMatchObject({ code: "host_denied", status: 403 });
  });

  it("rejects an API origin outside the operator allowlist", async () => {
    await expect(
      validateNetwork(
        {
          ...connection,
          api: {
            databaseIdentity: "2c878880-ec61-43d9-a857-1ee32038a3fd",
            deploymentId: "test",
            origin: "http://127.0.0.1:4012",
            token: "test-only",
          },
        },
        config
      )
    ).rejects.toMatchObject({ code: "origin_denied", status: 403 });
  });
});
