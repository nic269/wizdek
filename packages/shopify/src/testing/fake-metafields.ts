/**
 * Metafield and metaobject definitions for the fake Admin API: listing,
 * creating, updating and deleting definitions, as the metafields page does.
 * Every store pointed at one fake server shares these definitions.
 */

export const fakeMetafieldsSdl = `
  enum MetafieldOwnerType {
    ARTICLE BLOG COLLECTION COMPANY COMPANY_LOCATION CUSTOMER DRAFTORDER
    LOCATION ORDER PAGE PRODUCT PRODUCTVARIANT SHOP
  }
  type MetafieldDefinitionType { name: String! }
  type MetafieldDefinitionValidation { name: String! value: String }
  type MetafieldAccess { admin: String storefront: String customerAccount: String }
  type MetafieldCapability { enabled: Boolean! }
  type MetafieldCapabilities {
    adminFilterable: MetafieldCapability!
    analyticsQueryable: MetafieldCapability!
    cartToOrderCopyable: MetafieldCapability!
    smartCollectionCondition: MetafieldCapability!
    uniqueValues: MetafieldCapability!
  }
  type MetafieldDefinitionConstraints { key: String }
  type StandardMetafieldDefinitionTemplate { id: ID! }
  type MetafieldDefinition implements Node {
    id: ID!
    name: String!
    namespace: String!
    key: String!
    description: String
    ownerType: MetafieldOwnerType!
    metafieldsCount: Int!
    type: MetafieldDefinitionType!
    validations: [MetafieldDefinitionValidation!]!
    access: MetafieldAccess!
    pinnedPosition: Int
    standardTemplate: StandardMetafieldDefinitionTemplate
    constraints: MetafieldDefinitionConstraints
    capabilities: MetafieldCapabilities!
  }
  type MetafieldDefinitionConnection {
    nodes: [MetafieldDefinition!]!
    pageInfo: PageInfo!
  }
  type MetaobjectDefinition { id: ID! name: String! type: String! }
  type MetaobjectDefinitionConnection {
    nodes: [MetaobjectDefinition!]!
    pageInfo: PageInfo!
  }
  input MetafieldDefinitionValidationInput { name: String! value: String! }
  input MetafieldAccessInput { admin: String storefront: String customerAccount: String }
  input MetafieldCapabilityInput { enabled: Boolean! }
  input MetafieldCapabilityCreateInput {
    adminFilterable: MetafieldCapabilityInput
    analyticsQueryable: MetafieldCapabilityInput
    cartToOrderCopyable: MetafieldCapabilityInput
    smartCollectionCondition: MetafieldCapabilityInput
    uniqueValues: MetafieldCapabilityInput
  }
  input MetafieldDefinitionInput {
    name: String!
    namespace: String!
    key: String!
    description: String
    ownerType: MetafieldOwnerType!
    type: String!
    validations: [MetafieldDefinitionValidationInput!]
    access: MetafieldAccessInput
    capabilities: MetafieldCapabilityCreateInput
    pin: Boolean
  }
  input MetafieldDefinitionUpdateInput {
    name: String
    namespace: String!
    key: String!
    description: String
    ownerType: MetafieldOwnerType!
  }
  type MetafieldDefinitionCreatePayload {
    createdDefinition: MetafieldDefinition
    userErrors: [UserError!]!
  }
  type MetafieldDefinitionUpdatePayload {
    updatedDefinition: MetafieldDefinition
    userErrors: [UserError!]!
  }
  type MetafieldDefinitionDeletePayload {
    deletedDefinitionId: ID
    userErrors: [UserError!]!
  }

  extend type Query {
    metafieldDefinitions(
      ownerType: MetafieldOwnerType!
      first: Int
      after: String
    ): MetafieldDefinitionConnection!
    metafieldDefinitionTypes: [MetafieldDefinitionType!]!
    metaobjectDefinitions(first: Int, after: String): MetaobjectDefinitionConnection!
    nodes(ids: [ID!]!): [Node]!
  }

  extend type Mutation {
    metafieldDefinitionCreate(
      definition: MetafieldDefinitionInput!
    ): MetafieldDefinitionCreatePayload
    metafieldDefinitionUpdate(
      definition: MetafieldDefinitionUpdateInput!
    ): MetafieldDefinitionUpdatePayload
    metafieldDefinitionDelete(
      id: ID!
      deleteAllAssociatedMetafields: Boolean
    ): MetafieldDefinitionDeletePayload
  }
`;

/** The types the fake offers; those with a `list.` twin can hold a list. */
const TYPES = [
  "boolean",
  "color",
  "date",
  "json",
  "metaobject_reference",
  "mixed_reference",
  "multi_line_text_field",
  "number_decimal",
  "number_integer",
  "product_reference",
  "rich_text_field",
  "single_line_text_field",
  "url",
];
const LIST_TYPES = [
  "date",
  "metaobject_reference",
  "number_integer",
  "product_reference",
  "single_line_text_field",
];

const METAOBJECTS = [
  {
    id: "gid://shopify/MetaobjectDefinition/1",
    name: "Size chart",
    type: "size_chart",
  },
  {
    id: "gid://shopify/MetaobjectDefinition/2",
    name: "Care guide",
    type: "care_guide",
  },
];

interface StoredDefinition {
  description: string;
  id: string;
  key: string;
  metafieldsCount: number;
  name: string;
  namespace: string;
  ownerType: string;
  pinnedPosition: number | null;
  type: string;
  validations: { name: string; value: string }[];
}

export interface FakeMetafieldValues {
  count: number;
  key: string;
  namespace: string;
  ownerType: string;
}

const RESERVED_NAMESPACE = /^shopify/;
const capability = (enabled = false) => ({ enabled });

const toGraphql = (definition: StoredDefinition) => ({
  __typename: "MetafieldDefinition",
  access: {
    admin: "MERCHANT_READ_WRITE",
    customerAccount: "NONE",
    storefront: "NONE",
  },
  capabilities: {
    adminFilterable: capability(),
    analyticsQueryable: capability(),
    cartToOrderCopyable: capability(),
    smartCollectionCondition: capability(),
    uniqueValues: capability(),
  },
  constraints: { key: null },
  description: definition.description,
  id: definition.id,
  key: definition.key,
  metafieldsCount: definition.metafieldsCount,
  name: definition.name,
  namespace: definition.namespace,
  ownerType: definition.ownerType,
  pinnedPosition: definition.pinnedPosition,
  standardTemplate: null,
  type: { name: definition.type },
  validations: definition.validations,
});

const page = <T>(items: T[]) => ({
  nodes: items,
  pageInfo: { endCursor: null, hasNextPage: false },
});

export const createFakeMetafields = () => {
  const definitions = new Map<string, StoredDefinition>();
  let nextId = 0;
  const find = (ownerType: string, namespace: string, key: string) =>
    [...definitions.values()].find(
      (item) =>
        item.ownerType === ownerType &&
        item.namespace === namespace &&
        item.key === key
    );

  const resolvers = {
    metafieldDefinitionCreate: ({
      definition,
    }: {
      definition: {
        description?: string;
        key: string;
        name: string;
        namespace: string;
        ownerType: string;
        pin?: boolean;
        type: string;
        validations?: { name: string; value: string }[];
      };
    }) => {
      const fail = (field: string, message: string) => ({
        createdDefinition: null,
        userErrors: [{ field: ["definition", field], message }],
      });
      if (RESERVED_NAMESPACE.test(definition.namespace)) {
        return fail("namespace", "Namespace shopify is reserved for Shopify.");
      }
      if (find(definition.ownerType, definition.namespace, definition.key)) {
        return fail(
          "key",
          `Key is in use for ${definition.ownerType.toLowerCase()} metafields on the '${definition.namespace}' namespace.`
        );
      }
      const base = definition.type.replace("list.", "");
      const known = definition.type.startsWith("list.")
        ? LIST_TYPES.includes(base)
        : TYPES.includes(base);
      if (!known) {
        return fail("type", `Type ${definition.type} is not supported.`);
      }
      nextId += 1;
      const stored: StoredDefinition = {
        description: definition.description ?? "",
        id: `gid://shopify/MetafieldDefinition/${nextId}`,
        key: definition.key,
        metafieldsCount: 0,
        name: definition.name,
        namespace: definition.namespace,
        ownerType: definition.ownerType,
        pinnedPosition: definition.pin ? 1 : null,
        type: definition.type,
        validations: definition.validations ?? [],
      };
      definitions.set(stored.id, stored);
      return { createdDefinition: toGraphql(stored), userErrors: [] };
    },
    metafieldDefinitionDelete: ({ id }: { id: string }) => {
      if (!definitions.delete(id)) {
        return {
          deletedDefinitionId: null,
          userErrors: [{ field: ["id"], message: "Definition not found." }],
        };
      }
      return { deletedDefinitionId: id, userErrors: [] };
    },
    metafieldDefinitions: ({ ownerType }: { ownerType: string }) =>
      page(
        [...definitions.values()]
          .filter((item) => item.ownerType === ownerType)
          .map(toGraphql)
      ),
    metafieldDefinitionTypes: () =>
      [...TYPES, ...LIST_TYPES.map((type) => `list.${type}`)].map((name) => ({
        name,
      })),
    metafieldDefinitionUpdate: ({
      definition,
    }: {
      definition: {
        description?: string;
        key: string;
        name?: string;
        namespace: string;
        ownerType: string;
      };
    }) => {
      const stored = find(
        definition.ownerType,
        definition.namespace,
        definition.key
      );
      if (!stored) {
        return {
          updatedDefinition: null,
          userErrors: [
            { field: ["definition"], message: "Definition not found." },
          ],
        };
      }
      stored.name = definition.name ?? stored.name;
      stored.description = definition.description ?? stored.description;
      return { updatedDefinition: toGraphql(stored), userErrors: [] };
    },
    metaobjectDefinitions: () => page(METAOBJECTS),
    nodes: ({ ids }: { ids: string[] }) =>
      ids.map((id) => {
        const stored = definitions.get(id);
        return stored ? toGraphql(stored) : null;
      }),
  };

  return {
    resolvers,
    /** Pretends this many resources hold a value for each definition. */
    seedValues: (values: FakeMetafieldValues[]) => {
      for (const value of values) {
        const stored = find(value.ownerType, value.namespace, value.key);
        if (stored) {
          stored.metafieldsCount = value.count;
        }
      }
    },
  };
};
