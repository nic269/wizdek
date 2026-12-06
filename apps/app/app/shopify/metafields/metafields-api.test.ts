import { describe, expect, it, vi } from "vitest";

import {
  type CreateRow,
  checkMutation,
  createInput,
  newRow,
  readResponse,
  validateRows,
} from "./metafields-api";

vi.mock("@repo/api/client", () => ({ apiClient: {} }));

const row = (patch: Partial<CreateRow>): CreateRow => ({
  ...newRow(),
  identifier: "custom.care",
  name: "Care instructions",
  type: "multi_line_text_field",
  ...patch,
});
const none = new Set<string>();

describe("metafield batch validation", () => {
  it("rejects a key repeated in the batch before any writes", () => {
    const first = row({ id: "1" });
    const second = row({ id: "2" });
    const errors = validateRows([first, second], none, "Fake Store");
    expect(errors.get("1")).toBe("");
    expect(errors.get("2")).toContain("appears twice");
  });
  it("rejects a key the store already has, naming the store", () => {
    const errors = validateRows(
      [row({ id: "1" })],
      new Set(["custom.care"]),
      "Fake Store"
    );
    expect(errors.get("1")).toBe(
      "custom.care already exists on Fake Store. Pick another key."
    );
  });
  it("rejects a malformed namespace.key", () => {
    for (const identifier of ["care", "ab.care", "custom.c", "a.b.c"]) {
      const errors = validateRows(
        [row({ id: "1", identifier })],
        none,
        "Fake Store"
      );
      expect(errors.get("1")).toContain("namespace.key");
    }
  });
  it("skips empty rows and requires a metaobject for references", () => {
    const errors = validateRows(
      [
        row({ id: "1", identifier: "", name: "" }),
        row({ id: "2", type: "metaobject_reference" }),
      ],
      none,
      "Fake Store"
    );
    expect(errors.has("1")).toBe(false);
    expect(errors.get("2")).toContain("metaobject");
  });
  it("splits the key, falls back to it for the name and applies the list mode", () => {
    expect(
      createInput(
        row({ list: true, name: " ", type: "single_line_text_field" }),
        "PRODUCT"
      )
    ).toEqual({
      description: "",
      key: "care",
      name: "custom.care",
      namespace: "custom",
      ownerType: "PRODUCT",
      type: "list.single_line_text_field",
      validations: [],
    });
  });
});

describe("Shopify response handling", () => {
  it("rejects top-level errors even alongside partial data", () => {
    expect(() =>
      readResponse({ data: {}, errors: [{ message: "Access denied" }] }, 200)
    ).toThrow("Access denied");
  });
  it("rejects transport failures and missing data", () => {
    expect(() => readResponse({}, 429)).toThrow("429");
    expect(() => readResponse(null, 200)).toThrow();
  });
  it("does not mistake mutation userErrors or null payloads for success", () => {
    expect(() =>
      checkMutation({
        createdDefinition: null,
        userErrors: [{ message: "Already exists" }],
      })
    ).toThrow("Already exists");
    expect(() => checkMutation(null)).toThrow();
    expect(() => checkMutation({ userErrors: [] })).toThrow();
  });
  it("requires Shopify confirmation for create, update and delete", () => {
    expect(() =>
      checkMutation({ createdDefinition: { id: "1" }, userErrors: [] })
    ).not.toThrow();
    expect(() =>
      checkMutation({ updatedDefinition: { id: "1" }, userErrors: [] })
    ).not.toThrow();
    expect(() =>
      checkMutation({ deletedDefinitionId: "1", userErrors: [] })
    ).not.toThrow();
  });
});
