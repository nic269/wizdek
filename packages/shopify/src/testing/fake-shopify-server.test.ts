import { getIntrospectionQuery } from "graphql";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type FakeShopifyServer,
  SEED_METAFIELD_VALUES_PATH,
  startFakeShopifyServer,
} from "./fake-shopify-server";

let server: FakeShopifyServer;

beforeAll(async () => {
  server = await startFakeShopifyServer();
  server.acceptToken("shpat_valid");
});

afterAll(async () => {
  await server.close();
});

const admin = async (
  query: string,
  variables?: Record<string, unknown>,
  token = "shpat_valid"
) => {
  const response = await fetch(`${server.url}/admin/api/2026-07/graphql.json`, {
    body: JSON.stringify({ query, variables }),
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": token,
    },
    method: "POST",
  });
  return {
    body: (await response.json()) as {
      data?: Record<string, unknown>;
      errors?: unknown;
      extensions?: { cost?: unknown };
    },
    status: response.status,
  };
};

describe("fake Shopify server", () => {
  it("answers introspection and the shop query with a cost extension", async () => {
    const introspection = await admin(getIntrospectionQuery());
    expect(introspection.body.data?.__schema).toBeDefined();

    const shop = await admin("{ shop { name myshopifyDomain currencyCode } }");
    expect(shop.body.data?.shop).toEqual({
      currencyCode: "USD",
      myshopifyDomain: "fake-store.myshopify.com",
      name: "Fake Store",
    });
    expect(shop.body.extensions?.cost).toMatchObject({ requestedQueryCost: 3 });
  });

  it("looks orders up and adds tags without duplicating them", async () => {
    server.seedOrder({
      id: "gid://shopify/Order/1",
      name: "#1001",
      tags: ["vip"],
      totalPrice: "1500.00",
    });
    const mutation =
      "mutation Tag($id: ID!, $tags: [String!]!) { tagsAdd(id: $id, tags: $tags) { node { id } userErrors { field message } } }";

    const lookup = await admin(
      '{ orders(first: 1, query: "name:#1001") { nodes { id totalPriceSet { shopMoney { amount } } } } }'
    );
    expect(lookup.body.data?.orders).toEqual({
      nodes: [
        {
          id: "gid://shopify/Order/1",
          totalPriceSet: { shopMoney: { amount: "1500.00" } },
        },
      ],
    });

    const variables = { id: "gid://shopify/Order/1", tags: ["high-value"] };
    await admin(mutation, variables);
    const repeated = await admin(mutation, variables);
    expect(repeated.body.data?.tagsAdd).toEqual({
      node: { id: "gid://shopify/Order/1" },
      userErrors: [],
    });
    expect(server.order("gid://shopify/Order/1")?.tags).toEqual([
      "high-value",
      "vip",
    ]);

    const missing = await admin(mutation, {
      id: "gid://shopify/Order/404",
      tags: ["x"],
    });
    expect(missing.body.data?.tagsAdd).toMatchObject({
      node: null,
      userErrors: [{ message: "Order does not exist" }],
    });
  });

  it("creates, lists, updates and deletes metafield definitions", async () => {
    const create =
      "mutation Create($definition: MetafieldDefinitionInput!) { metafieldDefinitionCreate(definition: $definition) { createdDefinition { id key } userErrors { field message } } }";
    const input = {
      key: "fabric",
      name: "Fabric",
      namespace: "custom",
      ownerType: "PRODUCT",
      type: "single_line_text_field",
    };
    const created = await admin(create, { definition: input });
    const payload = created.body.data?.metafieldDefinitionCreate as
      | { createdDefinition: { id: string } }
      | undefined;
    const id = payload?.createdDefinition.id ?? "";
    expect(id).toContain("MetafieldDefinition");

    const duplicate = await admin(create, { definition: input });
    expect(duplicate.body.data?.metafieldDefinitionCreate).toMatchObject({
      createdDefinition: null,
      userErrors: [{ field: ["definition", "key"] }],
    });
    const reserved = await admin(create, {
      definition: { ...input, namespace: "shopify" },
    });
    expect(reserved.body.data?.metafieldDefinitionCreate).toMatchObject({
      userErrors: [{ field: ["definition", "namespace"] }],
    });

    await fetch(`${server.url}${SEED_METAFIELD_VALUES_PATH}`, {
      body: JSON.stringify([
        { count: 7, key: "fabric", namespace: "custom", ownerType: "PRODUCT" },
      ]),
      method: "POST",
    });
    const list = await admin(
      "{ metafieldDefinitions(ownerType: PRODUCT, first: 250) { nodes { key metafieldsCount type { name } } pageInfo { hasNextPage } } }"
    );
    expect(list.body.data?.metafieldDefinitions).toEqual({
      nodes: [
        {
          key: "fabric",
          metafieldsCount: 7,
          type: { name: "single_line_text_field" },
        },
      ],
      pageInfo: { hasNextPage: false },
    });

    const updated = await admin(
      "mutation Update($definition: MetafieldDefinitionUpdateInput!) { metafieldDefinitionUpdate(definition: $definition) { updatedDefinition { name } userErrors { message } } }",
      {
        definition: {
          key: "fabric",
          name: "Material",
          namespace: "custom",
          ownerType: "PRODUCT",
        },
      }
    );
    expect(updated.body.data?.metafieldDefinitionUpdate).toEqual({
      updatedDefinition: { name: "Material" },
      userErrors: [],
    });

    const nodes = await admin(
      "query Nodes($ids: [ID!]!) { nodes(ids: $ids) { ... on MetafieldDefinition { key } } }",
      { ids: [id] }
    );
    expect(nodes.body.data?.nodes).toEqual([{ key: "fabric" }]);

    const deleted = await admin(
      "mutation Delete($id: ID!) { metafieldDefinitionDelete(id: $id, deleteAllAssociatedMetafields: true) { deletedDefinitionId userErrors { message } } }",
      { id }
    );
    expect(deleted.body.data?.metafieldDefinitionDelete).toEqual({
      deletedDefinitionId: id,
      userErrors: [],
    });
  });

  it("simulates throttling and unauthorized responses on demand", async () => {
    server.throttleNext();
    const throttled = await admin("{ shop { name } }");
    expect(throttled.status).toBe(200);
    expect(throttled.body.errors).toEqual([
      { extensions: { code: "THROTTLED" }, message: "Throttled" },
    ]);

    server.failNextWithUnauthorized();
    expect((await admin("{ shop { name } }")).status).toBe(401);
    expect((await admin("{ shop { name } }")).status).toBe(200);
    expect(
      (await admin("{ shop { name } }", undefined, "shpat_unknown")).status
    ).toBe(401);
  });
});
