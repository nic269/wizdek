import { prisma } from "@repo/database";
import { ShopifyTransportError } from "../admin/errors";
import { decryptSecret } from "../crypto";
import { ShopifyOAuthError } from "../oauth/token-endpoint";
import { resolveAccessToken } from "./access-token-resolver";
import { recordShopifyAudit } from "./audit";
import { toConnectionError } from "./connect-store";
import { StoreConnectionError, StoreReconnectRequiredError } from "./errors";
import { saveStoreSettings } from "./save-store-settings";
import {
  getStore,
  type ShopifyStoreRecord,
  type StoreScope,
  updateStore,
} from "./store-repository";

export type StoreSecret = "accessToken" | "webhookSecret";

export interface StoreCredentialsChange {
  accessToken?: string | undefined;
  shopDomain?: string | undefined;
}

/**
 * Gives the store a name of the person's choosing, which health checks and
 * reconnects then keep. `null` goes back to the name Shopify reports, which
 * the next health check fills in.
 */
export const renameStore = (
  scope: StoreScope,
  name: string | null,
  actorId: string
) =>
  prisma.$transaction(async (transaction) => {
    await updateStore(
      scope,
      name === null
        ? { nameCustomized: false }
        : { name, nameCustomized: true },
      transaction
    );
    await recordShopifyAudit(transaction, {
      action: "shopify.store.renamed",
      actorId,
      metadata: { name, reset: name === null },
      organizationId: scope.organizationId,
      targetId: scope.storeId,
      targetType: "ShopifyStore",
    });
  });

/**
 * Changes the domain or the access token of a store connected by a pasted
 * token. The resulting pair is checked against Shopify first; nothing is
 * saved when Shopify refuses it. Stores whose tokens the toolkit obtains
 * itself are reconnected instead.
 */
export const updateStoreCredentials = async (
  scope: StoreScope,
  change: StoreCredentialsChange,
  actorId: string,
  options: { fetchImpl?: typeof fetch | undefined } = {}
): Promise<ShopifyStoreRecord> => {
  // A credentials endpoint still requires a token-based connection even
  // when a legacy caller submits an empty patch.
  if (change.accessToken === undefined && change.shopDomain === undefined) {
    const store = await getStore(scope);
    if (store.strategy !== "STATIC_TOKEN") {
      throw new StoreConnectionError(
        "STRATEGY_CONFLICT",
        "Reconnect this store to change its credentials."
      );
    }
    return store;
  }
  return saveStoreSettings(scope, change, actorId, options);
};

const readAccessToken = async (scope: StoreScope): Promise<string> => {
  try {
    return await resolveAccessToken(scope);
  } catch (error) {
    if (error instanceof StoreReconnectRequiredError) {
      throw new StoreConnectionError("SECRET_NOT_SET", error.message);
    }
    if (
      error instanceof ShopifyOAuthError ||
      error instanceof ShopifyTransportError
    ) {
      throw toConnectionError(error);
    }
    throw error;
  }
};

const readWebhookSecret = async (scope: StoreScope): Promise<string> => {
  const store = await getStore(scope);
  if (store.strategy !== "STATIC_TOKEN") {
    throw new StoreConnectionError(
      "SECRET_NOT_SET",
      "This store's webhooks are signed with its app's client secret."
    );
  }
  if (!store.webhookSecretEncrypted) {
    throw new StoreConnectionError(
      "SECRET_NOT_SET",
      "No webhook secret is saved for this store."
    );
  }
  return decryptSecret(store.webhookSecretEncrypted);
};

/**
 * Returns a store's access token or webhook secret in plaintext, so a person
 * allowed to manage the store can copy it. Each call is audited; the value
 * itself never reaches the audit log.
 */
export const revealStoreSecret = async (
  scope: StoreScope,
  secret: StoreSecret,
  actorId: string
): Promise<string> => {
  const value =
    secret === "accessToken"
      ? await readAccessToken(scope)
      : await readWebhookSecret(scope);
  await recordShopifyAudit(prisma, {
    action: "shopify.store.secret_revealed",
    actorId,
    metadata: { secret },
    organizationId: scope.organizationId,
    targetId: scope.storeId,
    targetType: "ShopifyStore",
  });
  return value;
};
