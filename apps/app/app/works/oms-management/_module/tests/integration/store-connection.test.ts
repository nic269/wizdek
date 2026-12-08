import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { databaseFingerprint } from "../../server/oms-api/client";
import type { Connection } from "../../server/profiles/schema";
import { storeCatalog } from "../../server/services/direct-reads";
import {
  executeDirectSettings,
  previewDirectSettings,
  type SettingsInput,
} from "../../server/services/direct-settings";
import { decryptOmsSecret } from "../../server/services/oms-secrets";
import { writeResources } from "../../server/settings";
import { omsPgTypes } from "../../server/target/clients";
import { temporaryControlStore } from "../fixtures/control-store";

it("verifies pasted tokens directly, preserves credentials on edits and rotates exchanged tokens", async () => {
  const url = process.env.OMS_TEST_POSTGRES_URL;
  if (!url) {
    throw new Error("A disposable OMS_TEST_POSTGRES_URL is required.");
  }
  const pool = new Pool({ connectionString: url, types: omsPgTypes });
  const db = await pool.connect();
  const control = temporaryControlStore();
  const connection: Connection = {
    accountIds: ["test"],
    api: null,
    database: {
      host: "localhost",
      name: "fixture",
      password: "fixture",
      port: 5432,
      tls: false,
      user: "fixture",
    },
    globalDiagnostics: false,
  };
  writeResources(control.store, databaseFingerprint(connection), {
    encryptionKey: "fixture-only",
  });
  const shopDomain = "fixture-shop.myshopify.com";
  const fetcher = vi.fn(async (request: string) =>
    Response.json(
      request.endsWith("/access_token")
        ? { access_token: "exchanged", expires_in: 86_400 }
        : {
            data: {
              shop: { myshopifyDomain: shopDomain, currencyCode: "HKD" },
              currentAppInstallation: {
                accessScopes: [{ handle: "read_orders" }],
              },
            },
          }
    )
  );
  vi.stubGlobal("fetch", fetcher);
  try {
    await db.query("BEGIN");
    await db.query(`CREATE TEMP TABLE site_setting(key text,value text);
      CREATE TYPE pg_temp."ShopifyStoreConnectionMode" AS ENUM ('CUSTOM_APP','HUB_APP');
      CREATE TEMP TABLE shopify_store(id text PRIMARY KEY,"accountId" text,name text,code text,"shopDomain" text,"orderPrefix" text,"connectionMode" "ShopifyStoreConnectionMode","webhookSignatureEncrypted" text,"customAppClientId" text,"customAppClientSecretEncrypted" text,status text default 'PENDING',scopes text[],"currencyCode" text,"connectedAt" timestamp,"lastHealthCheckAt" timestamp,"lastHealthCheckError" text,"createdAt" timestamp(3),"updatedAt" timestamp(3), UNIQUE("accountId","shopDomain"));
      CREATE TEMP TABLE shopify_token(id text,"storeId" text,"accessTokenEncrypted" text,"accessTokenExpiresAt" timestamp,"rotatedAt" timestamp,"revokedAt" timestamp,scopes text[],"createdAt" timestamp,"updatedAt" timestamp);`);
    const create: SettingsInput = {
      action: "shopify.store.create",
      accountId: "test",
      expectedVersion: null,
      payload: {
        name: "Fixture",
        orderPrefix: "hk",
        shopDomain,
        method: "token",
        accessToken: "pasted",
        webhookSignature: "signed",
      },
    };
    const saved = (await executeDirectSettings(db, connection, create)) as {
      storeId: string;
    };
    expect(fetcher.mock.calls.map(([u]) => u)).toEqual([
      `https://${shopDomain}/admin/api/2026-04/graphql.json`,
    ]);
    const store = async () =>
      (await db.query("SELECT * FROM shopify_store")).rows[0];
    const tokens = async () =>
      (await db.query('SELECT * FROM shopify_token WHERE "revokedAt" IS NULL'))
        .rows;
    expect(await store()).toMatchObject({
      status: "CONNECTED",
      code: "FIXTURE_SHOP",
      orderPrefix: "HK",
      scopes: ["read_orders"],
    });
    const catalog = await storeCatalog(db, {
      ...connection,
      accountIds: ["test"],
    });
    expect(catalog[0]).toMatchObject({
      id: saved.storeId,
      hasAccessToken: true,
      hasWebhookSignature: true,
    });
    expect(catalog[0]).not.toHaveProperty("accessTokenEncrypted");
    expect(catalog[0]).not.toHaveProperty("webhookSignatureEncrypted");
    expect(
      await storeCatalog(db, { ...connection, accountIds: ["other"] })
    ).toEqual([]);
    const [original] = await tokens();
    expect(decryptOmsSecret(connection, original.accessTokenEncrypted)).toBe(
      "pasted"
    );
    const edit: SettingsInput = {
      action: "shopify.store.update",
      accountId: "test",
      expectedVersion: (await store()).updatedAt.toISOString(),
      payload: {
        storeId: saved.storeId,
        name: "Renamed",
        orderPrefix: "",
        method: "keep",
      },
    };
    await expect(
      previewDirectSettings(db, { ...edit, accountId: "other" })
    ).rejects.toMatchObject({ code: "store_not_found" });
    await executeDirectSettings(db, connection, edit);
    expect(await tokens()).toEqual([original]);
    expect(
      decryptOmsSecret(connection, (await store()).webhookSignatureEncrypted)
    ).toBe("signed");
    await expect(
      executeDirectSettings(db, connection, edit)
    ).rejects.toMatchObject({ code: "version_conflict" });
    edit.expectedVersion = (await store()).updatedAt.toISOString();
    edit.payload = {
      ...edit.payload,
      method: "exchange",
      clientId: "app",
      clientSecret: "fixture-secret",
    };
    fetcher.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(
      executeDirectSettings(db, connection, edit)
    ).rejects.toMatchObject({ code: "shopify_connection_failed" });
    expect(await tokens()).toEqual([original]);
    await executeDirectSettings(db, connection, edit);
    const active = await tokens();
    expect(active).toHaveLength(1);
    expect(decryptOmsSecret(connection, active[0].accessTokenEncrypted)).toBe(
      "exchanged"
    );
    expect(active[0].accessTokenExpiresAt).toBeInstanceOf(Date);
    expect((await store()).connectionMode).toBe("CUSTOM_APP");
    const callsBeforeInstall = fetcher.mock.calls.length;
    for (const method of ["custom", "hub"]) {
      edit.expectedVersion = (await store()).updatedAt.toISOString();
      edit.payload = { ...edit.payload, method };
      await executeDirectSettings(db, connection, edit);
      const pending = await store();
      expect(pending.status).toBe("PENDING");
      expect(pending.connectionMode).toBe(
        method === "custom" ? "CUSTOM_APP" : "HUB_APP"
      );
      expect(await tokens()).toHaveLength(0);
    }
    expect((await storeCatalog(db, connection))[0]).toMatchObject({
      hasAccessToken: false,
      hasWebhookSignature: true,
    });
    expect(fetcher).toHaveBeenCalledTimes(callsBeforeInstall);
  } finally {
    vi.unstubAllGlobals();
    await db.query("ROLLBACK");
    db.release();
    await pool.end();
    control.close();
  }
});
