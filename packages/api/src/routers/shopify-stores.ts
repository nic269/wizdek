import { keys } from "@repo/auth/keys";
import { hasPermission } from "@repo/auth/permissions";
import { type Prisma, prisma } from "@repo/database";
import {
  countStoreUsage,
  deactivateStoreActivations,
  FlowServiceError,
} from "@repo/flows";
import { removeGrantsOf } from "@repo/functions";
import { listStoreApiVersions } from "@repo/shopify";
import { encryptSecret } from "@repo/shopify/crypto";
import {
  beginOAuthConnection,
  completeOAuthConnection,
  connectClientCredentialsStores,
  connectStaticTokenStore,
  deleteStore,
  disconnectStore,
  getStore,
  listStores,
  recordShopifyAudit,
  renameStore,
  revealStoreSecret,
  runStoreHealthCheck,
  type ShopifyStoreRecord,
  type StoreEnvironment,
  saveStoreSettings,
  setStoreEnvironment,
  updateStore,
  updateStoreCredentials,
} from "@repo/shopify/stores";
import { ApiError } from "../errors";
import { getJobProvider } from "../jobs";
import { SHOPIFY_OAUTH_CALLBACK_PATH } from "../shopify-oauth-callback";
import {
  requireOrganizationAccess,
  requireStorePermission,
  requireUser,
} from "./authz";
import { withFlowErrors } from "./flow-errors";
import { os } from "./implementer";
import { withGraphqlErrors, withShopifyErrors } from "./shopify-errors";

export const toPublicStore = (store: ShopifyStoreRecord) => ({
  apiVersion: store.apiVersion,
  appId: store.appId,
  connectedAt: store.connectedAt,
  createdAt: store.createdAt,
  currencyCode: store.currencyCode,
  environment: store.environment,
  hasWebhookSecret: Boolean(store.webhookSecretEncrypted),
  id: store.id,
  lastHealthCheckAt: store.lastHealthCheckAt,
  lastHealthCheckError: store.lastHealthCheckError,
  name: store.name,
  nameCustomized: store.nameCustomized,
  organizationId: store.organizationId,
  scopes: store.scopes,
  shopDomain: store.shopDomain,
  status: store.status,
  strategy: store.strategy,
  updatedAt: store.updatedAt,
});

const scopeOf = (store: ShopifyStoreRecord) => ({
  organizationId: store.organizationId,
  storeId: store.id,
});

const requireManager = (headers: Headers, organizationId: string) =>
  requireOrganizationAccess(headers, organizationId, "stores", "manage");

/** Applies the environment chosen on connect, when it differs. */
const applyEnvironment = async (
  store: ShopifyStoreRecord,
  environment: StoreEnvironment | undefined,
  actorId: string
) => {
  if (!environment || store.environment === environment) {
    return store;
  }
  await setStoreEnvironment(scopeOf(store), environment, actorId);
  return getStore(scopeOf(store));
};

/** Applies the environment and the name chosen on connect. */
const applyConnectChoices = async (
  store: ShopifyStoreRecord,
  {
    environment,
    name,
  }: { environment?: StoreEnvironment | undefined; name?: string | undefined },
  actorId: string
) => {
  const placed = await applyEnvironment(store, environment, actorId);
  if (!name || (placed.nameCustomized && placed.name === name)) {
    return placed;
  }
  await renameStore(scopeOf(placed), name, actorId);
  return getStore(scopeOf(placed));
};

export const shopifyStoresRouter = {
  beginOAuth: os.shopifyStores.beginOAuth.handler(
    async ({ context, input }) => {
      const { environment, name, ...connection } = input;
      const user = await requireManager(context.headers, input.organizationId);
      const redirectUrl = new URL(
        SHOPIFY_OAUTH_CALLBACK_PATH,
        keys().NEXT_PUBLIC_APP_URL
      ).toString();
      const result = await withShopifyErrors(() =>
        beginOAuthConnection({
          ...connection,
          actorId: user.id,
          redirectUri: redirectUrl,
        })
      );
      return {
        data: {
          authorizeUrl: result.authorizeUrl,
          installLink: result.installLink,
          redirectUrl,
          store: toPublicStore(
            await applyConnectChoices(
              result.store,
              { environment, name },
              user.id
            )
          ),
        },
      };
    }
  ),
  checkHealth: os.shopifyStores.checkHealth.handler(
    async ({ context, input }) => {
      const { store } = await requireStorePermission(
        context.headers,
        input.storeId,
        "stores",
        "read"
      );
      const scope = scopeOf(store);
      const result = await withShopifyErrors(() => runStoreHealthCheck(scope));
      return {
        data: {
          error: result.ok ? null : result.error,
          ok: result.ok,
          store: toPublicStore(await getStore(scope)),
        },
      };
    }
  ),
  completeOAuth: os.shopifyStores.completeOAuth.handler(
    async ({ context, input }) => {
      const user = await requireUser(context.headers);
      const store = await withShopifyErrors(() =>
        completeOAuthConnection({
          actorId: user.id,
          canManage: ({ organizationId }) =>
            hasPermission({
              action: "manage",
              module: "stores",
              organizationId,
              userId: user.id,
            }),
          rawQuery: input.query,
          storeId: input.storeId,
        })
      );
      return { data: toPublicStore(store) };
    }
  ),
  connectClientCredentials: os.shopifyStores.connectClientCredentials.handler(
    async ({ context, input }) => {
      const { environment, ...connection } = input;
      const user = await requireManager(context.headers, input.organizationId);
      const results = await withShopifyErrors(() =>
        connectClientCredentialsStores({ ...connection, actorId: user.id })
      );
      return {
        data: await Promise.all(
          results.map(async (result) => ({
            error: result.ok ? null : result.error,
            ok: result.ok,
            shopDomain: result.shopDomain,
            store: result.ok
              ? toPublicStore(
                  await applyEnvironment(result.store, environment, user.id)
                )
              : null,
          }))
        ),
      };
    }
  ),
  connectStaticToken: os.shopifyStores.connectStaticToken.handler(
    async ({ context, input }) => {
      const { environment, name, ...connection } = input;
      const user = await requireManager(context.headers, input.organizationId);
      const store = await withShopifyErrors(() =>
        connectStaticTokenStore({ ...connection, actorId: user.id })
      );
      return {
        data: toPublicStore(
          await applyConnectChoices(store, { environment, name }, user.id)
        ),
      };
    }
  ),
  disconnect: os.shopifyStores.disconnect.handler(
    async ({ context, input }) => {
      const { store, user } = await requireStorePermission(
        context.headers,
        input.storeId,
        "stores",
        "manage"
      );
      // Flows activated on the store are turned off first, while its
      // credentials can still remove their webhook subscriptions.
      await withFlowErrors(() =>
        deactivateStoreActivations(store, { jobs: getJobProvider() }, user.id)
      );
      const disconnected = await withShopifyErrors(() =>
        disconnectStore(scopeOf(store), user.id)
      );
      // Functions lose the store with its credentials.
      await removeGrantsOf("STORE", store.id);
      return { data: toPublicStore(disconnected) };
    }
  ),
  get: os.shopifyStores.get.handler(async ({ context, input }) => {
    const { store } = await requireStorePermission(
      context.headers,
      input.storeId,
      "stores",
      "read"
    );
    return { data: toPublicStore(store) };
  }),
  list: os.shopifyStores.list.handler(async ({ context, input }) => {
    await requireOrganizationAccess(
      context.headers,
      input.organizationId,
      "stores",
      "read"
    );
    const stores = await listStores(input.organizationId);
    return { data: stores.map(toPublicStore) };
  }),
  remove: os.shopifyStores.remove.handler(async ({ context, input }) => {
    const { store, user } = await requireStorePermission(
      context.headers,
      input.storeId,
      "stores",
      "manage"
    );
    const busy = new ApiError(
      "CONFLICT",
      "Wait for this store's active runs or activation changes to finish, then retry deletion.",
      409
    );
    const activeRuns = {
      status: { in: ["QUEUED", "RUNNING"] },
      storeId: store.id,
    } satisfies Prisma.FlowRunWhereInput;
    if (
      (await prisma.flowActivation.findFirst({
        select: { id: true },
        where: { reservedUntil: { gt: new Date() }, storeId: store.id },
      })) ||
      (await prisma.flowRun.findFirst({
        select: { id: true },
        where: activeRuns,
      }))
    ) {
      throw busy;
    }
    try {
      await deactivateStoreActivations(
        store,
        { jobs: getJobProvider() },
        user.id,
        true
      );
    } catch (cause) {
      if (
        cause instanceof FlowServiceError &&
        cause.failure === "ACTIVATION_BUSY"
      ) {
        throw busy;
      }
      throw new ApiError(
        "SERVICE_UNAVAILABLE",
        "Could not remove a flow webhook or schedule. Check the connection and retry deleting the store.",
        503,
        undefined,
        { cause }
      );
    }
    await withShopifyErrors(() =>
      prisma.$transaction(async (db) => {
        // Lock the parent to prevent new FK references, then check any work
        // that started while the external resources were being cleaned up.
        await db.$queryRaw`SELECT id FROM shopify_store WHERE id = ${store.id} FOR UPDATE`;
        if (
          (await db.flowActivation.count({
            where: {
              OR: [
                { status: { not: "INACTIVE" } },
                { reservedUntil: { not: null } },
              ],
              storeId: store.id,
            },
          })) ||
          (await db.flowRun.findFirst({
            select: { id: true },
            where: activeRuns,
          }))
        ) {
          throw busy;
        }
        await deleteStore(scopeOf(store), db);
        await removeGrantsOf("STORE", store.id, db);
        await recordShopifyAudit(db, {
          action: "shopify.store.deleted",
          actorId: user.id,
          metadata: { shopDomain: store.shopDomain },
          organizationId: store.organizationId,
          targetId: store.id,
          targetType: "ShopifyStore",
        });
      })
    );
    return { data: { id: store.id } };
  }),
  revealSecret: os.shopifyStores.revealSecret.handler(
    async ({ context, input }) => {
      const { store, user } = await requireStorePermission(
        context.headers,
        input.storeId,
        "stores",
        "manage"
      );
      const value = await withShopifyErrors(() =>
        revealStoreSecret(scopeOf(store), input.secret, user.id)
      );
      return { data: { value } };
    }
  ),
  saveSettings: os.shopifyStores.saveSettings.handler(
    async ({ context, input }) => {
      const { store, user } = await requireStorePermission(
        context.headers,
        input.storeId,
        "stores",
        "manage"
      );
      const saved = await withShopifyErrors(() =>
        saveStoreSettings(scopeOf(store), input, user.id)
      );
      return { data: toPublicStore(saved) };
    }
  ),
  setWebhookSecret: os.shopifyStores.setWebhookSecret.handler(
    async ({ context, input }) => {
      const { store } = await requireStorePermission(
        context.headers,
        input.storeId,
        "stores",
        "manage"
      );
      const scope = scopeOf(store);
      await updateStore(scope, {
        webhookSecretEncrypted: encryptSecret(input.secret),
      });
      return { data: toPublicStore(await getStore(scope)) };
    }
  ),
  update: os.shopifyStores.update.handler(async ({ context, input }) => {
    const { store, user } = await requireStorePermission(
      context.headers,
      input.storeId,
      "stores",
      "manage"
    );
    const scope = scopeOf(store);
    if (
      input.apiVersion !== undefined &&
      input.apiVersion !== store.apiVersion
    ) {
      const { apiVersion } = input;
      const { versions } = await withGraphqlErrors(() =>
        listStoreApiVersions(scope)
      );
      if (
        !versions.some(
          (version) => version.handle === apiVersion && version.supported
        )
      ) {
        throw new ApiError(
          "VALIDATION_ERROR",
          "Choose a supported Admin API version for this store.",
          422
        );
      }
      await withShopifyErrors(() =>
        prisma.$transaction(async (db) => {
          await updateStore(scope, { apiVersion }, db);
          await recordShopifyAudit(db, {
            action: "shopify.store.api_version_changed",
            actorId: user.id,
            metadata: { apiVersion },
            organizationId: scope.organizationId,
            targetId: scope.storeId,
            targetType: "ShopifyStore",
          });
        })
      );
    }
    if (input.name !== undefined) {
      await renameStore(scope, input.name, user.id);
      if (input.name === null) {
        // Fills in the name Shopify reports; a failed check keeps the old one.
        await withShopifyErrors(() => runStoreHealthCheck(scope));
      }
    }
    return {
      data: toPublicStore(
        await applyEnvironment(
          await getStore(scope),
          input.environment,
          user.id
        )
      ),
    };
  }),
  updateCredentials: os.shopifyStores.updateCredentials.handler(
    async ({ context, input }) => {
      const { store, user } = await requireStorePermission(
        context.headers,
        input.storeId,
        "stores",
        "manage"
      );
      const updated = await withShopifyErrors(() =>
        updateStoreCredentials(
          scopeOf(store),
          { accessToken: input.accessToken, shopDomain: input.shopDomain },
          user.id
        )
      );
      return { data: toPublicStore(updated) };
    }
  ),
  usage: os.shopifyStores.usage.handler(async ({ context, input }) => {
    const { store } = await requireStorePermission(
      context.headers,
      input.storeId,
      "stores",
      "read"
    );
    return { data: await countStoreUsage(scopeOf(store)) };
  }),
  versions: os.shopifyStores.versions.handler(async ({ context, input }) => {
    const { store } = await requireStorePermission(
      context.headers,
      input.storeId,
      "stores",
      "manage"
    );
    return {
      data: await withGraphqlErrors(() => listStoreApiVersions(scopeOf(store))),
    };
  }),
};
