import { buildSchema } from "graphql";
import { describe, expect, it } from "vitest";
import { explorerFields, readSelection, toggleField } from "./explorer-tree";

const schema = buildSchema(`
  type Shop { name: String! currencyCode: String! }
  type Product { id: ID! title: String! }
  type ProductEdge { node: Product! }
  type ProductConnection { edges: [ProductEdge!]! }
  type QueryRoot {
    shop: Shop!
    products(first: Int, query: String): ProductConnection!
    legacy: String @deprecated(reason: "Gone")
  }
  type Mutation { tagsAdd(id: ID!): Shop }
  schema { query: QueryRoot mutation: Mutation }
`);

const flat = (query: string) => query.replace(/\s+/g, " ").trim();

describe("explorer tree", () => {
  it("reads the selected paths and arguments of the active operation", () => {
    const selection = readSelection(
      "query One { shop { name } } query Two { products(first: 3) { edges { node { id } } } }",
      "Two"
    );
    expect(selection?.name).toBe("Two");
    expect([...(selection?.paths ?? [])]).toEqual([
      "products",
      "products.edges",
      "products.edges.node",
      "products.edges.node.id",
    ]);
    expect(selection?.args.get("products")).toBe("(first: 3)");
    expect(readSelection("query {", null)).toBeNull();
  });

  it("adds a field with its missing parents and a first page", () => {
    const query = toggleField({
      operationName: null,
      path: ["products", "edges", "node", "title"],
      query: "query Shop { shop { name } }",
      schema,
    });
    expect(flat(query ?? "")).toBe(
      "query Shop { shop { name } products(first: 10) { edges { node { title } } } }"
    );
  });

  it("removes a field and the parents it leaves empty", () => {
    const query = toggleField({
      operationName: null,
      path: ["shop", "name"],
      query: "query Shop { shop { name } products { edges { node { id } } } }",
      schema,
    });
    expect(flat(query ?? "")).toBe(
      "query Shop { products { edges { node { id } } } }"
    );
  });

  it("starts a query in an empty editor", () => {
    expect(
      flat(
        toggleField({
          operationName: null,
          path: ["shop", "name"],
          query: "",
          schema,
        }) ?? ""
      )
    ).toBe("{ shop { name } }");
  });

  it("lists a type's fields, leaving deprecated ones out unless selected", () => {
    const fields = explorerFields(schema, "QueryRoot", "", null);
    expect(fields.map((field) => [field.name, field.leaf])).toEqual([
      ["shop", false],
      ["products", false],
    ]);
    const selected = readSelection("{ legacy }", null);
    expect(
      explorerFields(schema, "QueryRoot", "", selected).map(({ name }) => name)
    ).toContain("legacy");
  });
});
