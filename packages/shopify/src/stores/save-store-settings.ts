import { type Prisma, prisma } from "@repo/database";
import { executeAdminGraphqlOrThrow } from "../admin/admin-client";
import { ShopifyGraphqlError, ShopifyTransportError } from "../admin/errors";
import { encryptSecret } from "../crypto";
import {
  type ShopifyApiVersion,
  SUPPORTED_API_VERSIONS_QUERY,
} from "../graphql/execute-for-user";
import { ShopifyOAuthError } from "../oauth/token-endpoint";
import { normalizeShopDomain } from "../shop-domain";
import { resolveAccessToken } from "./access-token-resolver";
import { recordShopifyAudit, type ShopifyAuditAction } from "./audit";
import { toConnectionError } from "./connect-store";
import type { StoreEnvironment } from "./environment";
import { StoreConnectionError, StoreReconnectRequiredError } from "./errors";
import { probeShop, type ShopDetails } from "./health-check";
import {
  type DbClient,
  getStore,
  type ShopifyStoreRecord,
  type StoreScope,
  saveToken,
} from "./store-repository";

export interface StoreSettingsChange {
  accessToken?: string | undefined;
  apiVersion?: string | undefined;
  environment?: StoreEnvironment | undefined;
  name?: string | null | undefined;
  shopDomain?: string | undefined;
  webhookSecret?: string | undefined;
}

interface StoreAudit {
  action: ShopifyAuditAction;
  metadata: Prisma.InputJsonObject;
}

function assertCredentialStrategy(
  store: ShopifyStoreRecord,
  change: StoreSettingsChange
) {
  if (
    store.strategy !== "STATIC_TOKEN" &&
    (change.accessToken !== undefined ||
      change.shopDomain !== undefined ||
      change.webhookSecret !== undefined)
  ) {
    throw new StoreConnectionError(
      "STRATEGY_CONFLICT",
      "This store uses app-managed credentials. Reconnect it to change its domain or token."
    );
  }
}

/** Validate against the proposed destination and credentials, without updating
 * the store or changing its status if Shopify rejects the request. */
async function verifySettings(
  store: ShopifyStoreRecord,
  change: StoreSettingsChange,
  shopDomain: string,
  fetchImpl?: typeof fetch
): Promise<ShopDetails | undefined> {
  const credentialsChanged =
    shopDomain !== store.shopDomain || change.accessToken !== undefined;
  const versionChanged =
    change.apiVersion !== undefined && change.apiVersion !== store.apiVersion;
  const resettingName = change.name === null;
  if (!(credentialsChanged || versionChanged || resettingName)) {
    return;
  }
  try {
    const accessToken =
      change.accessToken ??
      (await resolveAccessToken(
        { organizationId: store.organizationId, storeId: store.id },
        { fetchImpl, recordRejection: false }
      ));
    const destination = { accessToken, fetchImpl, shopDomain };
    if (versionChanged) {
      const { publicApiVersions } = await executeAdminGraphqlOrThrow<{
        publicApiVersions: ShopifyApiVersion[];
      }>({
        ...destination,
        apiVersion: store.apiVersion,
        operationName: "ApiVersions",
        query: SUPPORTED_API_VERSIONS_QUERY,
      });
      if (
        !publicApiVersions.some(
          ({ handle, supported }) => supported && handle === change.apiVersion
        )
      ) {
        throw new StoreConnectionError(
          "UNSUPPORTED_API_VERSION",
          "Choose a supported Admin API version for this store."
        );
      }
    }
    if (credentialsChanged || resettingName) {
      return await probeShop({
        ...destination,
        apiVersion: change.apiVersion ?? store.apiVersion,
      });
    }
  } catch (error) {
    // Resetting auto-naming is meaningful offline too. The next health check
    // fills in Shopify's name when the store can be reached.
    const unavailable =
      error instanceof ShopifyOAuthError ||
      error instanceof ShopifyTransportError ||
      error instanceof ShopifyGraphqlError ||
      error instanceof StoreReconnectRequiredError;
    if (
      resettingName &&
      !credentialsChanged &&
      !versionChanged &&
      unavailable
    ) {
      return;
    }
    if (error instanceof StoreReconnectRequiredError) {
      throw new StoreConnectionError("CREDENTIALS_REJECTED", error.message);
    }
    throw toConnectionError(error);
  }
}

function storeEdits(
  store: ShopifyStoreRecord,
  change: StoreSettingsChange,
  shopDomain: string,
  details?: ShopDetails
) {
  const data: Prisma.ShopifyStoreUpdateInput = {};
  const audits: StoreAudit[] = [];
  if (details) {
    const now = new Date();
    Object.assign(data, {
      connectedAt: store.connectedAt ?? now,
      currencyCode: details.currencyCode,
      lastHealthCheckAt: now,
      lastHealthCheckError: null,
      scopes: details.scopes,
      status: "CONNECTED",
    });
    if (!store.nameCustomized || change.name === null) {
      data.name = details.shopName;
    }
  }
  if (shopDomain !== store.shopDomain || change.accessToken !== undefined) {
    data.shopDomain = shopDomain;
    audits.push({
      action: "shopify.store.credentials_updated",
      metadata: {
        shopDomain,
        tokenReplaced: change.accessToken !== undefined,
        ...(shopDomain === store.shopDomain
          ? {}
          : { previousShopDomain: store.shopDomain }),
      },
    });
  }
  if (change.name !== undefined) {
    data.nameCustomized = change.name !== null;
    if (change.name !== null) {
      data.name = change.name;
    }
    audits.push({
      action: "shopify.store.renamed",
      metadata: { name: change.name, reset: change.name === null },
    });
  }
  if (
    change.apiVersion !== undefined &&
    change.apiVersion !== store.apiVersion
  ) {
    data.apiVersion = change.apiVersion;
    audits.push({
      action: "shopify.store.api_version_changed",
      metadata: { apiVersion: change.apiVersion },
    });
  }
  if (
    change.environment !== undefined &&
    change.environment !== store.environment
  ) {
    data.environment = change.environment;
    audits.push({
      action: "shopify.store.environment_changed",
      metadata: { environment: change.environment },
    });
  }
  if (change.webhookSecret !== undefined) {
    data.webhookSecretEncrypted = encryptSecret(change.webhookSecret);
    audits.push({
      action: "shopify.store.webhook_secret_updated",
      metadata: {},
    });
  }
  return { audits, data };
}

async function assertDomainCanChange(db: DbClient, storeId: string) {
  const registration = await db.flowActivation.findFirst({
    select: { id: true },
    where: {
      OR: [
        { status: "ACTIVE" },
        { reservedUntil: { not: null } },
        { webhookSubscriptionId: { not: null } },
      ],
      storeId,
    },
  });
  if (registration) {
    throw new StoreConnectionError(
      "STORE_IN_USE",
      "Turn off the flows activated on this store before changing its domain."
    );
  }
}

export async function saveStoreSettings(
  scope: StoreScope,
  change: StoreSettingsChange,
  actorId: string,
  options: { fetchImpl?: typeof fetch | undefined } = {}
): Promise<ShopifyStoreRecord> {
  const store = await getStore(scope);
  assertCredentialStrategy(store, change);
  const shopDomain =
    change.shopDomain === undefined
      ? store.shopDomain
      : normalizeShopDomain(change.shopDomain);
  const domainChanged = shopDomain !== store.shopDomain;
  if (domainChanged) {
    await assertDomainCanChange(prisma, store.id);
  }
  const details = await verifySettings(
    store,
    change,
    shopDomain,
    options.fetchImpl
  );
  const { data, audits } = storeEdits(store, change, shopDomain, details);
  if (!audits.length) {
    return store;
  }
  try {
    return await prisma.$transaction(async (db) => {
      // Activations reserve under this parent lock. Recheck after network I/O
      // so a concurrent disconnect, token change or activation cannot be lost.
      await db.$queryRaw`SELECT id FROM shopify_store WHERE id = ${store.id} AND "organizationId" = ${scope.organizationId} FOR UPDATE`;
      const latest = await getStore(scope, db);
      if (latest.updatedAt.getTime() !== store.updatedAt.getTime()) {
        throw new StoreConnectionError(
          "STORE_SETTINGS_CHANGED",
          "Store settings changed. Refresh the store and try again."
        );
      }
      if (domainChanged) {
        await assertDomainCanChange(db, store.id);
      }
      const updated = await db.shopifyStore.update({
        data,
        where: { id: store.id },
      });
      if (change.accessToken !== undefined && details) {
        await saveToken(
          store.id,
          {
            accessToken: change.accessToken,
            accessTokenExpiresAt: undefined,
            refreshToken: undefined,
            refreshTokenExpiresAt: undefined,
            scopes: details.scopes,
          },
          "revoke",
          db
        );
      }
      for (const audit of audits) {
        await recordShopifyAudit(db, {
          ...audit,
          actorId,
          organizationId: scope.organizationId,
          targetId: store.id,
          targetType: "ShopifyStore",
        });
      }
      return updated;
    });
  } catch (error) {
    if (
      domainChanged &&
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new StoreConnectionError(
        "DOMAIN_TAKEN",
        `Another store in this organization already uses ${shopDomain}.`
      );
    }
    throw error;
  }
}
