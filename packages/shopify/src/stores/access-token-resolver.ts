import { prisma } from "@repo/database";
import { decryptSecret } from "../crypto";
import { requestClientCredentialsToken } from "../oauth/client-credentials";
import { refreshAccessToken } from "../oauth/refresh-access-token";
import { ShopifyOAuthError } from "../oauth/token-endpoint";
import type {
  ShopifyAppCredentials,
  ShopifyTokenRequestOptions,
  ShopifyTokenResult,
} from "../oauth/types";
import { StoreReconnectRequiredError } from "./errors";
import {
  type DbClient,
  findActiveToken,
  getStore,
  lockStore,
  markStoreReconnectRequired,
  type ShopifyStoreWithApp,
  type ShopifyTokenRecord,
  type StoreScope,
  saveToken,
} from "./store-repository";

/** Tokens this close to expiry are renewed before use. */
export const TOKEN_RENEWAL_MARGIN_MS = 5 * 60 * 1000;

/** Room for one token request (30 s) plus the queries around it. */
const RENEWAL_TRANSACTION_TIMEOUT_MS = 45_000;

export type ResolveAccessTokenOptions = ShopifyTokenRequestOptions & {
  recordRejection?: boolean;
};

const requireEnabled = (store: ShopifyStoreWithApp) => {
  if (store.status === "DISCONNECTED") {
    throw new StoreReconnectRequiredError(
      store.id,
      "This store is disconnected."
    );
  }
};

const isUsable = (
  token: ShopifyTokenRecord | null
): token is ShopifyTokenRecord =>
  token !== null &&
  (token.accessTokenExpiresAt === null ||
    token.accessTokenExpiresAt.getTime() - Date.now() >
      TOKEN_RENEWAL_MARGIN_MS);

const appCredentials = (store: ShopifyStoreWithApp): ShopifyAppCredentials => {
  if (!store.app) {
    throw new StoreReconnectRequiredError(
      store.id,
      "The store is not linked to a Shopify app."
    );
  }
  return {
    clientId: store.app.clientId,
    clientSecret: decryptSecret(store.app.clientSecretEncrypted),
  };
};

const requestRenewal = (
  store: ShopifyStoreWithApp,
  current: ShopifyTokenRecord | null,
  options: ResolveAccessTokenOptions
): Promise<ShopifyTokenResult> => {
  const credentials = appCredentials(store);
  if (store.strategy === "CLIENT_CREDENTIALS") {
    return requestClientCredentialsToken(
      { ...credentials, shop: store.shopDomain },
      options
    );
  }
  if (!current?.refreshTokenEncrypted) {
    throw new StoreReconnectRequiredError(
      store.id,
      "The access token expired and no refresh token is stored."
    );
  }
  if (
    current.refreshTokenExpiresAt &&
    current.refreshTokenExpiresAt.getTime() <= Date.now()
  ) {
    throw new StoreReconnectRequiredError(
      store.id,
      "The Shopify refresh token expired. Reconnect the store."
    );
  }
  return refreshAccessToken(
    {
      ...credentials,
      refreshToken: decryptSecret(current.refreshTokenEncrypted),
      shop: store.shopDomain,
    },
    options
  );
};

const rejectionReason = (error: unknown) => {
  if (error instanceof StoreReconnectRequiredError) {
    return error.message;
  }
  if (error instanceof ShopifyOAuthError && error.isRejection) {
    return "Shopify rejected the credentials. Reconnect the store.";
  }
  throw error;
};

// A failed refresh must not mark a newer connection as rejected. Save
// permanent rejections under the same lock, then throw after commit.
const renewUnderLock = async (
  scope: StoreScope,
  options: ResolveAccessTokenOptions,
  maintenanceTokenId?: string
) => {
  const result = await prisma.$transaction(
    async (transaction: DbClient) => {
      await lockStore(transaction, scope.storeId);
      const store = await getStore(scope, transaction);
      const current = await findActiveToken(store.id, transaction);
      if (
        maintenanceTokenId &&
        (store.status !== "CONNECTED" ||
          store.strategy !== "OAUTH" ||
          current?.id !== maintenanceTokenId)
      ) {
        return null;
      }
      requireEnabled(store);
      if (!maintenanceTokenId && isUsable(current)) {
        return decryptSecret(current.accessTokenEncrypted);
      }
      let renewed: ShopifyTokenResult;
      try {
        renewed = await requestRenewal(store, current, options);
      } catch (error) {
        const reason = rejectionReason(error);
        if (options.recordRejection !== false) {
          await markStoreReconnectRequired(scope, reason, transaction);
        }
        return new StoreReconnectRequiredError(store.id, reason);
      }
      await saveToken(
        store.id,
        {
          ...renewed,
          scopes: renewed.scopes.length > 0 ? renewed.scopes : store.scopes,
        },
        "rotate",
        transaction
      );
      return renewed.accessToken;
    },
    {
      maxWait: RENEWAL_TRANSACTION_TIMEOUT_MS,
      timeout: RENEWAL_TRANSACTION_TIMEOUT_MS,
    }
  );
  if (result instanceof StoreReconnectRequiredError) {
    throw result;
  }
  return result;
};

export const resolveAccessToken = async (
  scope: StoreScope,
  options: ResolveAccessTokenOptions = {}
): Promise<string> => {
  const store = await getStore(scope);
  requireEnabled(store);
  const current = await findActiveToken(store.id);
  if (isUsable(current)) {
    return decryptSecret(current.accessTokenEncrypted);
  }
  if (store.strategy === "STATIC_TOKEN") {
    throw new StoreReconnectRequiredError(
      store.id,
      "No access token is stored for this store."
    );
  }
  const token = await renewUnderLock(scope, options);
  if (!token) {
    throw new StoreReconnectRequiredError(
      store.id,
      "This connection changed. Try again."
    );
  }
  return token;
};

const REFRESH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Keep idle stores connected without refreshing hourly. No plaintext token
 * leaves this module. Repeated scans skip pairs rotated by another worker. */
export const maintainShopifyTokens = async (
  options: ShopifyTokenRequestOptions & {
    signal?: AbortSignal;
    organizationId?: string;
  } = {}
) => {
  const cutoff = new Date(Date.now() + REFRESH_WINDOW_MS);
  const counts = { renewed: 0, reconnect: 0, failed: 0 };
  let after: string | undefined;
  while (true) {
    const batch = await prisma.shopifyToken.findMany({
      where: {
        ...(after ? { id: { gt: after } } : {}),
        revokedAt: null,
        rotatedAt: null,
        refreshTokenExpiresAt: { lte: cutoff },
        store: {
          status: "CONNECTED",
          strategy: "OAUTH",
          ...(options.organizationId
            ? { organizationId: options.organizationId }
            : {}),
        },
      },
      orderBy: { id: "asc" },
      select: {
        id: true,
        storeId: true,
        store: { select: { organizationId: true } },
      },
      take: 50,
    });
    for (const row of batch) {
      options.signal?.throwIfAborted();
      after = row.id;
      try {
        const token = await renewUnderLock(
          { storeId: row.storeId, organizationId: row.store.organizationId },
          options,
          row.id
        );
        if (token) {
          counts.renewed += 1;
        }
      } catch (error) {
        if (error instanceof StoreReconnectRequiredError) {
          counts.reconnect += 1;
        } else {
          counts.failed += 1;
        }
      }
    }
    if (batch.length < 50) {
      return counts;
    }
  }
};
