import { describe, expect, it } from "vitest";
import { previewQuery, resultSummary } from "./sql-model";

describe("SQL editor", () => {
  it("quotes every identifier and orders composite keys by key position", () => {
    expect(
      previewQuery({
        schema: "my.schema",
        name: 'a"; drop --',
        kind: "Table",
        columns: [
          { name: "second", keyPosition: 2, type: "text" },
          { name: 'a"key', keyPosition: 1, type: "int" },
          { name: "note", keyPosition: null, type: "text" },
        ],
      })
    ).toBe(
      'SELECT * FROM "my.schema"."a""; drop --"\nORDER BY "a""key", "second"\nLIMIT 100;'
    );
    expect(
      previewQuery({
        schema: "public",
        name: "view",
        kind: "View",
        columns: [],
      })
    ).toBe('SELECT * FROM "public"."view"\nLIMIT 100;');
  });
  it("distinguishes affected rows, empty results and DDL", () => {
    const result = {
      command: "UPDATE",
      elapsedMs: 1,
      fields: [],
      rows: [],
      rowCount: 2,
      truncated: false,
    };
    expect(resultSummary(result)).toBe("2 rows affected");
    expect(
      resultSummary({ ...result, command: "CREATE", rowCount: null })
    ).toBe("CREATE completed");
    expect(
      resultSummary({
        ...result,
        command: "SELECT",
        fields: [{ name: "id", dataTypeId: 23 }],
        rowCount: 0,
      })
    ).toBe("0 rows");
  });
});
