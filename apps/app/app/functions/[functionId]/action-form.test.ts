import { describe, expect, it } from "vitest";
import { actionSchema, paramsToSend, selectedActionKey } from "./action-form";
import type { CodeFunction } from "./use-function-editor";

const empty = {
  properties: {},
  required: [],
  type: "object",
  "x-order": [],
} satisfies NonNullable<CodeFunction["paramsSchema"]>;

const inspect = {
  ...empty,
  properties: { dryRun: { default: true }, orderId: { type: "string" } },
  required: ["orderId"],
  "x-order": ["orderId", "dryRun"],
} satisfies NonNullable<CodeFunction["paramsSchema"]>;

const fn = {
  actions: [
    { key: "list", label: "List variants", schema: empty },
    { key: "inspect", label: "Inspect order", schema: inspect },
  ],
  paramsSchema: null,
};

describe("action form", () => {
  it("selects a named action on a function without main and respects an explicit choice", () => {
    expect(selectedActionKey(fn, "")).toBe("list");
    expect(actionSchema(fn, selectedActionKey(fn, "inspect"))).toEqual(inspect);
    expect(actionSchema(fn, "removed")).toBeUndefined();
  });

  it("keeps main selectable alongside actions and supports uninspected legacy sources", () => {
    expect(selectedActionKey({ ...fn, paramsSchema: empty }, "")).toBe("");
    expect(selectedActionKey({ actions: [], paramsSchema: null }, "")).toBe("");
    expect(paramsToSend(null, { custom: true })).toEqual({ custom: true });
  });

  it("only sends selected action fields, honoring explicit false and declared defaults", () => {
    const values = { orderId: "12", variantId: "7" };
    expect(paramsToSend(empty, values)).toEqual({});
    expect(paramsToSend(inspect, values)).toEqual({
      dryRun: true,
      orderId: "12",
    });
    expect(paramsToSend(inspect, { ...values, dryRun: false })).toEqual({
      dryRun: false,
      orderId: "12",
    });
  });
});
