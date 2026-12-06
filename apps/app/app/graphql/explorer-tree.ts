import {
  type ArgumentNode,
  type DocumentNode,
  type FieldNode,
  type GraphQLField,
  type GraphQLSchema,
  getNamedType,
  isInterfaceType,
  isLeafType,
  isObjectType,
  Kind,
  type OperationDefinitionNode,
  type OperationTypeNode,
  parse,
  print,
  type SelectionNode,
  type SelectionSetNode,
} from "graphql";

/** The operation the explorer edits: the named one, or the first. */
const findOperation = (
  document: DocumentNode,
  operationName: string | null
): OperationDefinitionNode | undefined => {
  const operations = document.definitions.filter(
    (definition): definition is OperationDefinitionNode =>
      definition.kind === Kind.OPERATION_DEFINITION
  );
  return (
    (operationName
      ? operations.find((operation) => operation.name?.value === operationName)
      : undefined) ?? operations[0]
  );
};

const fieldsOf = (set: SelectionSetNode | undefined): FieldNode[] =>
  (set?.selections ?? []).filter(
    (selection): selection is FieldNode => selection.kind === Kind.FIELD
  );

const argumentsText = (field: FieldNode) =>
  field.arguments?.length
    ? `(${field.arguments.map((argument) => print(argument)).join(", ")})`
    : "";

export interface ExplorerSelection {
  /** Arguments written on each selected object field, by path. */
  args: ReadonlyMap<string, string>;
  kind: OperationTypeNode;
  name: string | null;
  /** Dotted paths of every selected field, such as `products.edges`. */
  paths: ReadonlySet<string>;
}

/**
 * What the active operation selects. Null when the text doesn't parse, so
 * the explorer can say so instead of guessing.
 */
export const readSelection = (
  query: string,
  operationName: string | null
): ExplorerSelection | null => {
  if (!query.trim()) {
    return {
      args: new Map(),
      kind: "query" as OperationTypeNode,
      name: null,
      paths: new Set(),
    };
  }
  let document: DocumentNode;
  try {
    document = parse(query);
  } catch {
    return null;
  }
  const operation = findOperation(document, operationName);
  if (!operation) {
    return {
      args: new Map(),
      kind: "query" as OperationTypeNode,
      name: null,
      paths: new Set(),
    };
  }
  const paths = new Set<string>();
  const args = new Map<string, string>();
  const walk = (set: SelectionSetNode | undefined, prefix: string) => {
    for (const field of fieldsOf(set)) {
      const path = prefix ? `${prefix}.${field.name.value}` : field.name.value;
      paths.add(path);
      const text = argumentsText(field);
      if (text) {
        args.set(path, text);
      }
      walk(field.selectionSet, path);
    }
  };
  walk(operation.selectionSet, "");
  return {
    args,
    kind: operation.operation,
    name: operation.name?.value ?? null,
    paths,
  };
};

/** A new connection field asks for a first page, as Shopify requires one. */
const defaultArguments = (
  definition: GraphQLField<unknown, unknown> | undefined
): ArgumentNode[] => {
  const first = definition?.args.find((argument) => argument.name === "first");
  if (!first || getNamedType(first.type).name !== "Int") {
    return [];
  }
  return [
    {
      kind: Kind.ARGUMENT,
      name: { kind: Kind.NAME, value: "first" },
      value: { kind: Kind.INT, value: "10" },
    },
  ];
};

const childFields = (schema: GraphQLSchema | null, typeName: string | null) => {
  const type = typeName && schema ? schema.getType(typeName) : null;
  return type && (isObjectType(type) || isInterfaceType(type))
    ? type.getFields()
    : null;
};

const emptySet = (): SelectionSetNode => ({
  kind: Kind.SELECTION_SET,
  selections: [],
});

/**
 * Adds the field at `path` when it is missing and removes it when present.
 * Missing parents are added on the way; a parent left with nothing selected
 * is removed too, so the document stays valid.
 */
const toggleIn = (
  set: SelectionSetNode,
  path: readonly string[],
  schema: GraphQLSchema | null,
  typeName: string | null
): SelectionSetNode => {
  const [name, ...rest] = path;
  if (!name) {
    return set;
  }
  const existing = fieldsOf(set).find(
    (field) => field.name.value === name && !field.alias
  );
  const definition = childFields(schema, typeName)?.[name];
  const without = (node: SelectionNode) => node !== existing;
  if (rest.length === 0) {
    if (existing) {
      return { ...set, selections: set.selections.filter(without) };
    }
    return {
      ...set,
      selections: [
        ...set.selections,
        { kind: Kind.FIELD, name: { kind: Kind.NAME, value: name } },
      ],
    };
  }
  const childType = definition ? getNamedType(definition.type).name : null;
  const base: FieldNode = existing ?? {
    arguments: defaultArguments(definition),
    kind: Kind.FIELD,
    name: { kind: Kind.NAME, value: name },
  };
  const inner = toggleIn(
    base.selectionSet ?? emptySet(),
    rest,
    schema,
    childType
  );
  const others = set.selections.filter(without);
  if (inner.selections.length === 0) {
    return { ...set, selections: others };
  }
  const next: FieldNode = { ...base, selectionSet: inner };
  if (!existing) {
    return { ...set, selections: [...others, next] };
  }
  return {
    ...set,
    selections: set.selections.map((node) => (node === existing ? next : node)),
  };
};

/**
 * The query with one field ticked or unticked. An empty editor gets a new
 * query. Returns null when the text doesn't parse.
 */
export const toggleField = ({
  operationName,
  path,
  query,
  schema,
}: {
  operationName: string | null;
  path: readonly string[];
  query: string;
  schema: GraphQLSchema | null;
}): string | null => {
  let document: DocumentNode;
  try {
    document = query.trim() ? parse(query) : parse("query { __typename }");
  } catch {
    return null;
  }
  let operation = findOperation(document, operationName);
  if (!operation) {
    document = {
      ...document,
      definitions: [
        ...document.definitions,
        ...parse("query { __typename }").definitions,
      ],
    };
    operation = findOperation(document, null);
  }
  if (!operation) {
    return null;
  }
  const blank = !query.trim();
  const root =
    operation.operation === "mutation"
      ? (schema?.getMutationType()?.name ?? null)
      : (schema?.getQueryType()?.name ?? null);
  const start = blank ? emptySet() : operation.selectionSet;
  const target = operation;
  const updated: OperationDefinitionNode = {
    ...target,
    selectionSet: toggleIn(start, path, schema, root),
  };
  return print({
    ...document,
    definitions: document.definitions.map((definition) =>
      definition === target ? updated : definition
    ),
  });
};

export interface ExplorerField {
  args: string;
  /** Object fields open into their own fields; leaves are checkboxes. */
  leaf: boolean;
  name: string;
  path: string;
  typeName: string;
}

/** The fields of a type as explorer rows, with the operation's arguments. */
export const explorerFields = (
  schema: GraphQLSchema | null,
  typeName: string | null,
  prefix: string,
  selection: ExplorerSelection | null
): ExplorerField[] => {
  const fields = childFields(schema, typeName);
  if (!fields) {
    return [];
  }
  return (
    Object.values(fields)
      .map((field) => ({
        field,
        path: prefix ? `${prefix}.${field.name}` : field.name,
      }))
      // Deprecated fields show only while the query still asks for them.
      .filter(
        ({ field, path }) =>
          !field.deprecationReason || Boolean(selection?.paths.has(path))
      )
      .map(({ field, path }) => {
        const named = getNamedType(field.type);
        return {
          args: selection?.args.get(path) ?? "",
          leaf: isLeafType(named),
          name: field.name,
          path,
          typeName: named.name,
        };
      })
  );
};
