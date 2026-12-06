import { apiClient } from "@repo/api/client";
import {
  isMixed,
  needsMetaobject,
  referenceValidations,
} from "./metaobject-validation";

export interface Definition {
  description: string | null;
  id: string;
  key: string;
  /** How many resources hold a value for it. */
  metafieldsCount: number;
  name: string;
  namespace: string;
  type: { name: string };
  validations: { name: string; value: string }[];
}

export const LIST = `query Definitions($ownerType: MetafieldOwnerType!, $after: String) {
  metafieldDefinitions(ownerType: $ownerType, first: 100, after: $after) {
    nodes { id name namespace key description metafieldsCount type { name } validations { name value } }
    pageInfo { hasNextPage endCursor }
  }
}`;
export const CREATE = `mutation CreateDefinition($definition: MetafieldDefinitionInput!) {
  metafieldDefinitionCreate(definition: $definition) { createdDefinition { id } userErrors { field message } }
}`;
export const UPDATE = `mutation UpdateDefinition($definition: MetafieldDefinitionUpdateInput!) {
  metafieldDefinitionUpdate(definition: $definition) { updatedDefinition { id } userErrors { field message } }
}`;
export const DELETE = `mutation DeleteDefinition($id: ID!, $deleteValues: Boolean!) {
  metafieldDefinitionDelete(id: $id, deleteAllAssociatedMetafields: $deleteValues) { deletedDefinitionId userErrors { field message } }
}`;
export const TYPES =
  "query DefinitionTypes { metafieldDefinitionTypes { name } }";

/** Uses the existing authenticated, permission-checked and audited GraphQL proxy. */
export async function execute<T>(
  storeId: string,
  query: string,
  variables: Record<string, unknown> = {}
): Promise<T> {
  const { data } = await apiClient.shopifyGraphql.execute({
    query,
    storeId,
    variables,
  });
  return readResponse<T>(data.body, data.httpStatus);
}

export function readResponse<T>(body: unknown, status: number): T {
  const response = body as { data?: T; errors?: { message: string }[] } | null;
  if (status >= 400 || response?.errors?.length || !response?.data) {
    throw new Error(
      response?.errors?.map((error) => error.message).join("; ") ||
        `Shopify request failed (${status}).`
    );
  }
  return response.data;
}

export interface MutationPayload {
  createdDefinition?: { id: string } | null;
  deletedDefinitionId?: string | null;
  updatedDefinition?: { id: string } | null;
  userErrors: { field?: string[]; message: string }[];
}
export function checkMutation(payload: MutationPayload | null | undefined) {
  if (!payload) {
    throw new Error(
      "Shopify returned no mutation result. Refresh before retrying."
    );
  }
  if (payload.userErrors.length) {
    throw new Error(
      payload.userErrors.map((error) => error.message).join("; ")
    );
  }
  if (
    !(
      payload.createdDefinition?.id ||
      payload.updatedDefinition?.id ||
      payload.deletedDefinitionId
    )
  ) {
    throw new Error(
      "Shopify did not confirm the change. Refresh before retrying."
    );
  }
}

/** One row of the create drawer. */
export interface CreateRow {
  description: string;
  error: string;
  id: string;
  /** "namespace.key". */
  identifier: string;
  list: boolean;
  /** Metaobject definitions a reference field may point to. */
  metaobjectIds: string[];
  name: string;
  /** The base type, without "list.". */
  type: string;
}

export const newRow = (): CreateRow => ({
  description: "",
  error: "",
  id: crypto.randomUUID(),
  identifier: "",
  list: false,
  metaobjectIds: [],
  name: "",
  type: "single_line_text_field",
});

/** A row counts once its name or its key has been typed. */
export const isFilled = (row: CreateRow) =>
  Boolean(row.name.trim() || row.identifier.trim());

const IDENTIFIER_PATTERN = /^([\w-]{3,255})\.([\w-]{2,64})$/;
export const definitionKey = (item: { key: string; namespace: string }) =>
  `${item.namespace}.${item.key}`;

const rowError = (
  row: CreateRow,
  taken: ReadonlySet<string>,
  storeName: string
): string => {
  const identifier = row.identifier.trim();
  if (!IDENTIFIER_PATTERN.test(identifier)) {
    return "Use namespace.key: letters, numbers, hyphens or underscores, with at least 3 characters before the dot and 2 after.";
  }
  if (taken.has(identifier)) {
    return `${identifier} already exists on ${storeName}. Pick another key.`;
  }
  if ((row.name.trim() || identifier).length > 255) {
    return "Keep the name to 255 characters.";
  }
  if (row.description.length > 65_535) {
    return "Keep the description to 65,535 characters.";
  }
  if (needsMetaobject(row.type) && !row.metaobjectIds.length) {
    return isMixed(row.type)
      ? "Choose at least one metaobject this field can point to."
      : "Choose the metaobject this field points to.";
  }
  return "";
};

/**
 * Each filled row's error, or "" when it can be created. A key that is
 * already on the store, or repeated in the batch, is an error.
 */
export function validateRows(
  rows: readonly CreateRow[],
  existing: ReadonlySet<string>,
  storeName: string
): Map<string, string> {
  const errors = new Map<string, string>();
  const seen = new Set<string>();
  for (const row of rows.filter(isFilled)) {
    const identifier = row.identifier.trim();
    const error = seen.has(identifier)
      ? `${identifier} appears twice in this batch.`
      : rowError(row, existing, storeName);
    seen.add(identifier);
    errors.set(row.id, error);
  }
  return errors;
}

/** The input Shopify needs to create a row's definition. */
export function createInput(row: CreateRow, ownerType: string) {
  const identifier = row.identifier.trim();
  const [namespace = "", key = ""] = identifier.split(".");
  const type = row.list ? `list.${row.type}` : row.type;
  return {
    description: row.description,
    key,
    name: row.name.trim() || identifier,
    namespace,
    ownerType,
    type,
    validations: referenceValidations(type, row.metaobjectIds),
  };
}

export async function runMutation(
  storeId: string,
  query: string,
  variables: Record<string, unknown>
) {
  const data = await execute<Record<string, MutationPayload>>(
    storeId,
    query,
    variables
  );
  checkMutation(Object.values(data)[0]);
}

export async function listDefinitions(
  storeId: string,
  ownerType: string
): Promise<Definition[]> {
  const result: Definition[] = [];
  let after: string | null = null;
  do {
    const data: {
      metafieldDefinitions: {
        nodes: Definition[];
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
      };
    } = await execute(storeId, LIST, { after, ownerType });
    result.push(...data.metafieldDefinitions.nodes);
    const page = data.metafieldDefinitions.pageInfo;
    if (page.hasNextPage && (!page.endCursor || after === page.endCursor)) {
      throw new Error("Invalid definition pagination cursor.");
    }
    after = page.hasNextPage ? page.endCursor : null;
  } while (after);
  return result;
}
