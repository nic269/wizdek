import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import {
  type ConnectionStrategy,
  domain,
  storeForm,
} from "../../lib/store-connection";
import { invariant, ManagementError } from "../errors";
import type { Connection } from "../profiles/schema";
import type { SettingsInput } from "./direct-settings";
import { encryptOmsSecret } from "./oms-secrets";

function parse(input: SettingsInput) {
  const create = input.action === "shopify.store.create";
  const result = storeForm(create).safeParse(input.payload);
  invariant(
    input.accountId && result.success,
    "invalid_store",
    "Check the account, store details and selected credentials."
  );
  return result.data;
}
async function readStore(db: PoolClient, input: SettingsInput, lock = false) {
  const p = parse(input);
  if ("shopDomain" in p) {
    return null;
  }
  const [row] = (
    await db.query(
      `SELECT id,name,"shopDomain","orderPrefix","connectionMode",status,"updatedAt" FROM shopify_store WHERE id=$1 AND "accountId"=$2 ${lock ? "FOR UPDATE" : ""}`,
      [p.storeId, input.accountId]
    )
  ).rows;
  invariant(
    row,
    "store_not_found",
    "Store was not found in this account.",
    404
  );
  return { ...row, updatedAt: new Date(row.updatedAt).toISOString() };
}
export const previewStore = (db: PoolClient, input: SettingsInput) =>
  readStore(db, input);

async function shopifyJson(shop: string, path: string, init: RequestInit) {
  try {
    const response = await fetch(`https://${domain.parse(shop)}${path}`, {
      ...init,
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    if (response.ok) {
      return await response.json();
    }
  } catch {
    /* Report an actionable error without returning upstream secrets. */
  }
  throw new ManagementError(
    "shopify_connection_failed",
    "Could not verify the connection with Shopify. Check the shop domain and credentials.",
    422
  );
}

const VERSION = /^\d{4}-\d{2}$/;
async function connect(
  db: PoolClient,
  shop: string,
  method: ConnectionStrategy
) {
  if (method.method !== "token" && method.method !== "exchange") {
    return null;
  }
  let accessToken: string;
  let expiresAt: Date | null = null;
  if (method.method === "token") {
    ({ accessToken } = method);
  } else {
    const result = await shopifyJson(shop, "/admin/oauth/access_token", {
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: method.clientId,
        client_secret: method.clientSecret,
      }),
    });
    const token = z
      .object({
        access_token: z.string().min(1),
        expires_in: z.number().positive(),
      })
      .safeParse(result);
    invariant(
      token.success,
      "exchange_failed",
      "Shopify did not issue a valid access token.",
      422
    );
    accessToken = token.data.access_token;
    expiresAt = new Date(Date.now() + token.data.expires_in * 1000);
  }
  const setting = await db.query(
    "SELECT value FROM site_setting WHERE key='shopifyApiVersion'"
  );
  const apiVersion = setting.rows[0]?.value || "2026-04";
  invariant(
    VERSION.test(apiVersion),
    "invalid_version",
    "Check the OMS Shopify API version."
  );
  const response = await shopifyJson(
    shop,
    `/admin/api/${apiVersion}/graphql.json`,
    {
      body: JSON.stringify({
        query:
          "{ shop { myshopifyDomain currencyCode } currentAppInstallation { accessScopes { handle } } }",
      }),
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": accessToken,
      },
    }
  );
  const verified = z
    .object({
      errors: z.undefined().optional(),
      data: z.object({
        shop: z.object({
          myshopifyDomain: z.literal(shop),
          currencyCode: z.string(),
        }),
        currentAppInstallation: z.object({
          accessScopes: z.array(z.object({ handle: z.string() })),
        }),
      }),
    })
    .safeParse(response);
  invariant(
    verified.success,
    "invalid_token",
    "Shopify could not verify this token for the selected shop.",
    422
  );
  return {
    accessToken,
    expiresAt,
    currency: verified.data.data.shop.currencyCode,
    scopes: verified.data.data.currentAppInstallation.accessScopes.map(
      ({ handle }) => handle
    ),
  };
}

const now = "date_trunc('milliseconds',clock_timestamp() AT TIME ZONE 'UTC')";
export async function saveStore(
  db: PoolClient,
  connection: Connection,
  input: SettingsInput
) {
  const p = parse(input);
  const row = await readStore(db, input, true);
  invariant(
    (row?.updatedAt ?? null) === input.expectedVersion,
    "version_conflict",
    "The store changed. Reload before saving.",
    409
  );
  const shop: string = "shopDomain" in p ? p.shopDomain : row?.shopDomain;
  const id: string = row?.id ?? randomUUID();
  const token = await connect(db, shop, p);
  const signature = p.webhookSignature
    ? encryptOmsSecret(connection, p.webhookSignature)
    : null;
  const mode = "clientId" in p ? "CUSTOM_APP" : "HUB_APP";
  try {
    if (!row) {
      await db.query(
        `INSERT INTO shopify_store(id,"accountId",name,code,"shopDomain","orderPrefix","connectionMode",scopes,"createdAt","updatedAt")
        VALUES ($1,$2,$3,$4,$5,$6,$7,'{}',${now},${now})`,
        [
          id,
          input.accountId,
          p.name,
          shop.slice(0, shop.indexOf(".")).replaceAll("-", "_").toUpperCase(),
          shop,
          p.orderPrefix || null,
          mode,
        ]
      );
    }
    await db.query(
      `UPDATE shopify_store SET name=$2,"orderPrefix"=$3,
      "webhookSignatureEncrypted"=CASE WHEN $4 THEN $5 ELSE "webhookSignatureEncrypted" END,
      "updatedAt"=GREATEST(${now},"updatedAt"+interval '1 millisecond') WHERE id=$1`,
      [
        id,
        p.name,
        p.orderPrefix || null,
        p.webhookSignature !== undefined,
        signature,
      ]
    );
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      throw new ManagementError(
        "store_exists",
        "This account already uses the shop domain, store code or order prefix.",
        409
      );
    }
    throw error;
  }
  await replaceCredentials(db, connection, id, p, token);
  return { storeId: id, shopDomain: shop, name: p.name };
}

async function replaceCredentials(
  db: PoolClient,
  connection: Connection,
  id: string,
  p: ConnectionStrategy,
  token: Awaited<ReturnType<typeof connect>>
) {
  if (p.method === "keep") {
    return;
  }
  await db.query(
    `UPDATE shopify_token SET "revokedAt"=${now},"updatedAt"=${now} WHERE "storeId"=$1 AND "revokedAt" IS NULL`,
    [id]
  );
  if (token) {
    await db.query(
      `INSERT INTO shopify_token(id,"storeId","accessTokenEncrypted","accessTokenExpiresAt",scopes,"rotatedAt","createdAt","updatedAt")
        VALUES($1,$2,$3,$4,$5,${now},${now},${now})`,
      [
        randomUUID(),
        id,
        encryptOmsSecret(connection, token.accessToken),
        token.expiresAt,
        token.scopes,
      ]
    );
  }
  await db.query(
    `UPDATE shopify_store SET "connectionMode"=CASE WHEN $9 THEN "connectionMode" ELSE $2::"ShopifyStoreConnectionMode" END,
      "customAppClientId"=CASE WHEN $9 THEN "customAppClientId" ELSE $3 END,
      "customAppClientSecretEncrypted"=CASE WHEN $9 THEN "customAppClientSecretEncrypted" ELSE $4 END,
      status=$5,"connectedAt"=CASE WHEN $6 THEN ${now} END,"lastHealthCheckAt"=CASE WHEN $6 THEN ${now} END,
      "lastHealthCheckError"=NULL,scopes=$7,"currencyCode"=COALESCE($8,"currencyCode") WHERE id=$1`,
    [
      id,
      "clientId" in p ? "CUSTOM_APP" : "HUB_APP",
      "clientId" in p ? p.clientId : null,
      "clientSecret" in p ? encryptOmsSecret(connection, p.clientSecret) : null,
      token ? "CONNECTED" : "PENDING",
      !!token,
      token?.scopes ?? [],
      token?.currency ?? null,
      p.method === "token",
    ]
  );
}
