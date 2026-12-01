import { randomUUID } from "node:crypto";
import { prisma } from "@repo/database";
import {
  type FakeShopifyServer,
  startFakeShopifyServer,
} from "@repo/shopify/testing";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { type Actor, createApiHarness } from "./support";

vi.mock("@repo/auth/session", () => ({ getCurrentSession: vi.fn() }));

process.env.SHOPIFY_TOKEN_ENCRYPTION_KEY ??=
  "integration-test-encryption-key-32-chars";

const CLIENT_ID = "fake-client-id";
const CLIENT_SECRET = "fake-client-secret-value";
const STATIC_TOKEN = "shpat_static_token_value";
const REPLACEMENT_TOKEN = "shpat_replacement_token_value";
const WEBHOOK_SECRET = "webhook-signing-secret-value";
const ISSUED_TOKEN_PATTERN = /^shpat_fake_/;

const {
  call,
  cleanup,
  createActor,
  createActorWithPermissions,
  createOrganization,
} = createApiHarness();
let server: FakeShopifyServer;

const shop = () => `store-${randomUUID()}.myshopify.com`;

const connectStatic = async (actor: Actor, shopDomain = shop()) => {
  const response = await call(
    actor,
    "POST",
    `/api/organizations/${actor.organizationId}/shopify/stores/static-token`,
    { accessToken: STATIC_TOKEN, shopDomain }
  );
  expect(response.status).toBe(201);
  return response.json.data as { id: string; shopDomain: string };
};

const storePath = (storeId: string) => `/api/shopify/stores/${storeId}`;

const reveal = (actor: Actor, storeId: string, secret: string) =>
  call(actor, "POST", `${storePath(storeId)}/secrets/reveal`, { secret });

const auditCount = (action: string, targetId: string) =>
  prisma.auditLog.count({ where: { action, targetId } });

beforeAll(async () => {
  server = await startFakeShopifyServer({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
  });
  server.acceptToken(STATIC_TOKEN);
  server.acceptToken(REPLACEMENT_TOKEN);
  process.env.SHOPIFY_ADMIN_BASE_URL_OVERRIDE = server.url;
});

afterEach(cleanup);

afterAll(async () => {
  Reflect.deleteProperty(process.env, "SHOPIFY_ADMIN_BASE_URL_OVERRIDE");
  await server.close();
  await prisma.$disconnect();
});

describe("renaming a store", () => {
  it("keeps a chosen name through health checks and reconnects until reset", async () => {
    const owner = await createActor("Owner");
    const store = await connectStatic(owner);

    const renamed = await call(owner, "PATCH", storePath(store.id), {
      name: "  EVISU production  ",
    });
    expect(renamed.status).toBe(200);
    expect(renamed.json.data).toMatchObject({
      name: "EVISU production",
      nameCustomized: true,
    });

    await call(owner, "POST", `${storePath(store.id)}/health-check`);
    await connectStatic(owner, store.shopDomain);
    const kept = await call(owner, "GET", storePath(store.id));
    expect(kept.json.data.name).toBe("EVISU production");

    const reset = await call(owner, "PATCH", storePath(store.id), {
      name: null,
    });
    expect(reset.json.data).toMatchObject({
      name: "Fake Store",
      nameCustomized: false,
    });
    await expect(auditCount("shopify.store.renamed", store.id)).resolves.toBe(
      2
    );
  });

  it("still changes the environment on its own", async () => {
    const owner = await createActor("Owner");
    const store = await connectStatic(owner);

    const response = await call(owner, "PATCH", storePath(store.id), {
      environment: "PROD",
    });

    expect(response.json.data).toMatchObject({
      environment: "PROD",
      name: "Fake Store",
      nameCustomized: false,
    });
  });
});

describe("changing a store's credentials", () => {
  it("replaces the token after Shopify accepts it and revokes the old one", async () => {
    const owner = await createActor("Owner");
    const store = await connectStatic(owner);

    const response = await call(
      owner,
      "PUT",
      `${storePath(store.id)}/credentials`,
      { accessToken: REPLACEMENT_TOKEN }
    );

    expect(response.status).toBe(200);
    expect(response.json.data.status).toBe("CONNECTED");
    await expect(
      prisma.shopifyToken.count({
        where: { revokedAt: null, rotatedAt: null, storeId: store.id },
      })
    ).resolves.toBe(1);
    const copied = await reveal(owner, store.id, "accessToken");
    expect(copied.json.data.value).toBe(REPLACEMENT_TOKEN);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        action: "shopify.store.credentials_updated",
        targetId: store.id,
      },
    });
    expect(audit.metadata).toEqual({
      shopDomain: store.shopDomain,
      tokenReplaced: true,
    });
  });

  it("saves nothing when Shopify refuses the new token", async () => {
    const owner = await createActor("Owner");
    const store = await connectStatic(owner);

    const response = await call(
      owner,
      "PUT",
      `${storePath(store.id)}/credentials`,
      { accessToken: "shpat_unknown_token_value", shopDomain: shop() }
    );

    expect(response.status).toBe(422);
    const copied = await reveal(owner, store.id, "accessToken");
    expect(copied.json.data.value).toBe(STATIC_TOKEN);
    await expect(
      prisma.shopifyStore.findUniqueOrThrow({ where: { id: store.id } })
    ).resolves.toMatchObject({ shopDomain: store.shopDomain });
  });

  it("moves the store to a new domain with its current token", async () => {
    const owner = await createActor("Owner");
    const store = await connectStatic(owner);
    const shopDomain = shop();

    const response = await call(
      owner,
      "PUT",
      `${storePath(store.id)}/credentials`,
      { shopDomain: shopDomain.toUpperCase() }
    );

    expect(response.status).toBe(200);
    expect(response.json.data).toMatchObject({ id: store.id, shopDomain });
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: {
        action: "shopify.store.credentials_updated",
        targetId: store.id,
      },
    });
    expect(audit.metadata).toEqual({
      previousShopDomain: store.shopDomain,
      shopDomain,
      tokenReplaced: false,
    });
  });

  it("refuses a domain another store uses, or one with activated flows", async () => {
    const organization = await createOrganization();
    const owner = await createActor("Owner", organization);
    const first = await connectStatic(owner);
    const second = await connectStatic(owner);

    const taken = await call(
      owner,
      "PUT",
      `${storePath(second.id)}/credentials`,
      { shopDomain: first.shopDomain }
    );
    expect(taken.status).toBe(409);
    expect(taken.json.error.details.reason).toBe("DOMAIN_TAKEN");

    const flow = await prisma.flow.create({
      data: { name: "Order tagger", organizationId: owner.organizationId },
    });
    const version = await prisma.flowVersion.create({
      data: { definition: {}, flowId: flow.id, version: 1 },
    });
    await prisma.flowActivation.create({
      data: {
        flowId: flow.id,
        flowVersionId: version.id,
        status: "ACTIVE",
        storeId: second.id,
      },
    });
    const inUse = await call(
      owner,
      "PUT",
      `${storePath(second.id)}/credentials`,
      { shopDomain: shop() }
    );
    expect(inUse.status).toBe(409);
    expect(inUse.json.error.details.reason).toBe("STORE_IN_USE");
  });

  it("refuses stores whose token the toolkit obtains itself", async () => {
    const owner = await createActor("Owner");
    const app = await call(
      owner,
      "POST",
      `/api/organizations/${owner.organizationId}/shopify/apps`,
      {
        clientId: CLIENT_ID,
        clientSecret: CLIENT_SECRET,
        name: "Toolkit app",
        scopes: ["read_orders"],
      }
    );
    const connected = await call(
      owner,
      "POST",
      `/api/organizations/${owner.organizationId}/shopify/stores/client-credentials`,
      { appId: app.json.data.id, shopDomains: [shop()] }
    );
    const storeId = connected.json.data[0].store.id as string;

    const appSecret = await call(
      owner,
      "PATCH",
      `${storePath(storeId)}/settings`,
      { name: "Rejected", webhookSecret: WEBHOOK_SECRET }
    );
    expect(appSecret.status).toBe(409);
    expect((await call(owner, "GET", storePath(storeId))).json.data.name).toBe(
      "Fake Store"
    );
    const response = await call(
      owner,
      "PUT",
      `${storePath(storeId)}/credentials`,
      { accessToken: REPLACEMENT_TOKEN }
    );

    expect(response.status).toBe(409);
    const copied = await reveal(owner, storeId, "accessToken");
    expect(copied.status).toBe(200);
    expect(copied.json.data.value).toMatch(ISSUED_TOKEN_PATTERN);
    const webhook = await reveal(owner, storeId, "webhookSecret");
    expect(webhook.status).toBe(404);

    // Disconnecting an app-based store must also stop implicit token renewal.
    await call(owner, "DELETE", storePath(storeId));
    const grantsIssued = server.tokenRequests.length;
    const checked = await call(
      owner,
      "POST",
      `${storePath(storeId)}/health-check`
    );
    expect(checked.json.data).toMatchObject({
      ok: false,
      store: { status: "DISCONNECTED" },
    });
    expect(server.tokenRequests.length).toBe(grantsIssued);
    await expect(
      prisma.shopifyToken.count({ where: { storeId } })
    ).resolves.toBe(0);
  });
});

describe("copying a store's secrets", () => {
  it("returns the token and webhook secret to managers and audits each copy", async () => {
    const owner = await createActor("Owner");
    const store = await connectStatic(owner);

    const missing = await reveal(owner, store.id, "webhookSecret");
    expect(missing.status).toBe(404);

    await call(owner, "PUT", `${storePath(store.id)}/webhook-secret`, {
      secret: WEBHOOK_SECRET,
    });
    const token = await reveal(owner, store.id, "accessToken");
    const webhook = await reveal(owner, store.id, "webhookSecret");

    expect(token.json.data.value).toBe(STATIC_TOKEN);
    expect(webhook.json.data.value).toBe(WEBHOOK_SECRET);
    const audits = await prisma.auditLog.findMany({
      orderBy: { createdAt: "asc" },
      where: { action: "shopify.store.secret_revealed", targetId: store.id },
    });
    expect(audits.map(({ metadata }) => metadata)).toEqual([
      { secret: "accessToken" },
      { secret: "webhookSecret" },
    ]);
    for (const audit of audits) {
      expect(JSON.stringify(audit)).not.toContain(STATIC_TOKEN);
      expect(JSON.stringify(audit)).not.toContain(WEBHOOK_SECRET);
    }
  });

  it("answers 403 to members and 404 to other organizations", async () => {
    const organization = await createOrganization();
    const owner = await createActor("Owner", organization);
    const member = await createActor("Member", organization);
    const outsider = await createActor("Owner");
    const store = await connectStatic(owner);

    const responses = [
      await reveal(member, store.id, "accessToken"),
      await call(member, "PATCH", storePath(store.id), { name: "Mine" }),
      await call(member, "PUT", `${storePath(store.id)}/credentials`, {
        accessToken: REPLACEMENT_TOKEN,
      }),
      await reveal(outsider, store.id, "accessToken"),
      await call(outsider, "PUT", `${storePath(store.id)}/credentials`, {
        accessToken: REPLACEMENT_TOKEN,
      }),
    ];

    expect(responses.map(({ status }) => status)).toEqual([
      403, 403, 403, 404, 404,
    ]);
    await expect(
      auditCount("shopify.store.secret_revealed", store.id)
    ).resolves.toBe(0);
  });
});

describe("a store's default API version", () => {
  it("discovers supported versions with store manager access, persists a selection and uses it on the next request", async () => {
    const owner = await createActor("Owner");
    const manager = await createActorWithPermissions(owner.organizationId, [
      { action: "manage", module: "stores" },
    ]);
    const store = await connectStatic(owner);
    const path = storePath(store.id);
    const options = await call(manager, "GET", `${path}/settings/api-versions`);
    expect(options.json.data.versions).toContainEqual({
      displayName: "2026-04",
      handle: "2026-04",
      supported: true,
    });
    const unsupported = await call(manager, "PATCH", path, {
      apiVersion: "2026-10",
    });
    expect(unsupported.status).toBe(422);
    const saved = await call(manager, "PATCH", path, { apiVersion: "2026-04" });
    expect(saved.json.data.apiVersion).toBe("2026-04");
    expect((await call(owner, "GET", path)).json.data.apiVersion).toBe(
      "2026-04"
    );
    const query = await call(owner, "POST", `${path}/graphql`, {
      query: "query { shop { name } }",
    });
    expect(query.json.data.body.data.shop.name).toBe("Fake Store");
    expect(server.graphqlRequests.at(-1)?.apiVersion).toBe("2026-04");
  });
});

describe("permanently deleting a store", () => {
  it("removes its subscription, grants and run history while keeping the flow and audit trail", async () => {
    const owner = await createActor("Owner");
    const { organizationId } = owner;
    const store = await connectStatic(owner);
    const flow = await prisma.flow.create({
      data: { name: "Orders", organizationId },
    });
    const version = await prisma.flowVersion.create({
      data: { definition: {}, flowId: flow.id, version: 1 },
    });
    const subscription = "gid://shopify/WebhookSubscription/123";
    server.webhookSubscriptions.set(subscription, {
      topic: "ORDERS_CREATE",
      uri: "https://example.org/receive",
    });
    const reference = {
      flowId: flow.id,
      flowVersionId: version.id,
      storeId: store.id,
    };
    await prisma.flowActivation.create({
      data: {
        ...reference,
        status: "ACTIVE",
        webhookSubscriptionId: subscription,
      },
    });
    await prisma.flowRun.create({
      data: {
        ...reference,
        number: 1,
        organizationId,
        status: "SUCCEEDED",
        triggerType: "manual",
      },
    });
    const fn = await prisma.codeFunction.create({
      data: {
        name: "Read orders",
        organizationId,
        runtime: "NODE",
        sourceHash: "test",
      },
    });
    await prisma.codeFunctionGrant.create({
      data: {
        alias: "orders",
        functionId: fn.id,
        kind: "STORE",
        resourceId: store.id,
      },
    });
    const remove = () =>
      call(owner, "DELETE", `${storePath(store.id)}/permanent`);
    await prisma.flowRun.updateMany({
      data: { status: "RUNNING" },
      where: { storeId: store.id },
    });
    expect((await remove()).status).toBe(409);
    await prisma.flowRun.updateMany({
      data: { status: "SUCCEEDED" },
      where: { storeId: store.id },
    });
    await prisma.flowActivation.updateMany({
      data: { reservedUntil: new Date(Date.now() + 60_000) },
      where: { storeId: store.id },
    });
    expect((await remove()).status).toBe(409);
    expect((await call(owner, "DELETE", storePath(store.id))).status).toBe(409);
    await prisma.flowActivation.updateMany({
      data: { reservedUntil: null },
      where: { storeId: store.id },
    });
    server.failNextWithUnauthorized();
    expect((await remove()).status).toBe(503);
    expect(server.webhookSubscriptions.has(subscription)).toBe(true);
    await expect(
      prisma.flowActivation.findFirstOrThrow({ where: { storeId: store.id } })
    ).resolves.toMatchObject({
      status: "ACTIVE",
      webhookSubscriptionId: subscription,
    });
    const result = await call(
      owner,
      "DELETE",
      `${storePath(store.id)}/permanent`
    );
    expect(result.status).toBe(200);
    expect(result.json.data).toEqual({ id: store.id });
    expect(server.webhookSubscriptions.has(subscription)).toBe(false);
    await expect(
      prisma.shopifyStore.count({ where: { id: store.id } })
    ).resolves.toBe(0);
    await expect(
      prisma.flowRun.count({ where: { storeId: store.id } })
    ).resolves.toBe(0);
    await expect(
      prisma.codeFunctionGrant.count({ where: { resourceId: store.id } })
    ).resolves.toBe(0);
    await expect(prisma.flow.count({ where: { id: flow.id } })).resolves.toBe(
      1
    );
    await expect(auditCount("shopify.store.deleted", store.id)).resolves.toBe(
      1
    );
  });

  it("keeps a disconnected store until a manager in its own organization deletes it", async () => {
    const organization = await createOrganization();
    const owner = await createActor("Owner", organization);
    const viewer = await createActor("Viewer", organization);
    const outsider = await createActor("Owner");
    const store = await connectStatic(owner);
    const path = storePath(store.id);
    expect((await call(owner, "DELETE", path)).json.data.status).toBe(
      "DISCONNECTED"
    );
    expect((await call(viewer, "DELETE", `${path}/permanent`)).status).toBe(
      403
    );
    expect((await call(outsider, "DELETE", `${path}/permanent`)).status).toBe(
      404
    );
    expect((await call(owner, "GET", path)).status).toBe(200);
    expect((await call(owner, "DELETE", `${path}/permanent`)).status).toBe(200);
    expect((await call(owner, "GET", path)).status).toBe(404);
  });
});

describe("saving the edit form as one change", () => {
  it("validates the proposed token and version, saves all fields, and restores an automatic name", async () => {
    const owner = await createActor("Owner");
    const store = await connectStatic(owner);
    const path = `${storePath(store.id)}/settings`;
    const shopDomain = shop();
    // Inspect the fake server to verify which token both preflight calls used.
    const before = server.graphqlRequests.length;
    const result = await call(owner, "PATCH", path, {
      accessToken: REPLACEMENT_TOKEN,
      apiVersion: "2026-04",
      environment: "STAGING",
      name: "Orders",
      shopDomain,
      webhookSecret: WEBHOOK_SECRET,
    });
    expect(result.status).toBe(200);
    expect(result.json.data).toMatchObject({
      apiVersion: "2026-04",
      environment: "STAGING",
      hasWebhookSecret: true,
      name: "Orders",
      nameCustomized: true,
      shopDomain,
    });
    const preflight = server.graphqlRequests.slice(before);
    expect(preflight.map((req) => req.operationName)).toEqual([
      "ApiVersions",
      "StoreHealthCheck",
    ]);
    expect(
      preflight.every((req) => req.accessToken === REPLACEMENT_TOKEN)
    ).toBe(true);
    expect(preflight[1]?.apiVersion).toBe("2026-04");
    const audits = await prisma.auditLog.findMany({
      where: { targetId: store.id },
    });
    expect(audits.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        "shopify.store.api_version_changed",
        "shopify.store.credentials_updated",
        "shopify.store.renamed",
        "shopify.store.environment_changed",
        "shopify.store.webhook_secret_updated",
      ])
    );
    for (const secret of [REPLACEMENT_TOKEN, WEBHOOK_SECRET]) {
      expect(JSON.stringify(audits)).not.toContain(secret);
      expect(JSON.stringify(result.json)).not.toContain(secret);
    }
    expect((await reveal(owner, store.id, "accessToken")).json.data.value).toBe(
      REPLACEMENT_TOKEN
    );
    expect(
      (await reveal(owner, store.id, "webhookSecret")).json.data.value
    ).toBe(WEBHOOK_SECRET);
    const reset = await call(owner, "PATCH", path, { name: null });
    expect(reset.json.data).toMatchObject({
      name: "Fake Store",
      nameCustomized: false,
    });
  });

  it("keeps credentials, settings and audit unchanged on validation, role or database conflict", async () => {
    const org = await createOrganization();
    const owner = await createActor("Owner", org);
    const member = await createActor("Member", org);
    const outsider = await createActor("Owner");
    const store = await connectStatic(owner);
    const otherStore = await connectStatic(owner);
    const path = `${storePath(store.id)}/settings`;
    const settings = {
      accessToken: REPLACEMENT_TOKEN,
      environment: "PROD",
      name: "Changed",
      webhookSecret: WEBHOOK_SECRET,
    };
    const oldStore = await prisma.shopifyStore.findUnique({
      where: { id: store.id },
    });
    expect((await call(member, "PATCH", path, settings)).status).toBe(403);
    expect((await call(outsider, "PATCH", path, settings)).status).toBe(404);
    expect(
      (await call(owner, "PATCH", path, { ...settings, apiVersion: "2026-10" }))
        .status
    ).toBe(422);
    expect(
      (
        await call(owner, "PATCH", path, {
          ...settings,
          accessToken: "bad-token-value",
        })
      ).status
    ).toBe(422);
    expect(
      (
        await call(owner, "PATCH", path, {
          ...settings,
          shopDomain: otherStore.shopDomain,
        })
      ).status
    ).toBe(409);
    expect(
      await prisma.shopifyStore.findUnique({ where: { id: store.id } })
    ).toEqual(oldStore);
    expect(
      (await prisma.auditLog.findMany({ where: { targetId: store.id } })).map(
        (row) => row.action
      )
    ).toEqual(["shopify.store.connected"]);
    expect(
      await prisma.shopifyToken.count({ where: { storeId: store.id } })
    ).toBe(1);
    expect((await reveal(owner, store.id, "accessToken")).json.data.value).toBe(
      STATIC_TOKEN
    );
  });

  it("keeps a simultaneous disconnect when a credential probe returns later", async () => {
    const owner = await createActor("Owner");
    const store = await connectStatic(owner);
    const before = server.graphqlRequests.length;
    server.setLatency(250);
    try {
      const saving = call(owner, "PATCH", `${storePath(store.id)}/settings`, {
        accessToken: REPLACEMENT_TOKEN,
        name: "Orders",
      });
      await vi.waitFor(() =>
        expect(server.graphqlRequests.length).toBeGreaterThan(before)
      );
      expect((await call(owner, "DELETE", storePath(store.id))).status).toBe(
        200
      );
      const result = await saving;
      expect(result.status).toBe(409);
      expect(result.json.error.details.reason).toBe("STORE_SETTINGS_CHANGED");
      expect(
        (await call(owner, "GET", storePath(store.id))).json.data
      ).toMatchObject({
        name: "Fake Store",
        status: "DISCONNECTED",
      });
      expect(
        await prisma.shopifyToken.count({ where: { storeId: store.id } })
      ).toBe(0);
    } finally {
      server.setLatency(0);
    }
  });
});
