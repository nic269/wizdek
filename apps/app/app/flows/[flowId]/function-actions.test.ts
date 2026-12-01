import type { FlowDefinition } from "@repo/flows/definition";
import { describe, expect, it } from "vitest";
import {
  actionIssues,
  type FlowAction,
  findFlowAction,
  paletteActionId,
} from "./function-actions";

const inspect: FlowAction = {
  functionId: "fn-a",
  functionName: "Order tools",
  key: "inspectOrder",
  label: "Inspect order",
  schema: {
    properties: { orderId: { type: "string" } },
    required: ["orderId"],
    type: "object",
    "x-order": ["orderId"],
  },
};
const chain = (params: Record<string, unknown>): FlowDefinition => ({
  edges: [],
  nodes: [
    {
      config: {
        actionKey: inspect.key,
        functionId: inspect.functionId,
        params,
      },
      id: "inspect",
      name: inspect.label,
      position: { x: 1, y: 1 },
      type: "function.action",
    },
  ],
  schemaVersion: 1,
});

describe("flow function action selection", () => {
  it("keeps identically named actions from different functions distinct", () => {
    const other = { ...inspect, functionId: "fn-b" };
    expect(paletteActionId(other)).not.toBe(paletteActionId(inspect));
    expect(
      findFlowAction([other, inspect], {
        actionKey: "inspectOrder",
        functionId: "fn-a",
      })
    ).toEqual(inspect);
  });
  it("allows a prior result and flags absent, removed and obsolete arguments", () => {
    const definition = chain({ orderId: "{{ $json.id }}" });
    expect(actionIssues(definition, [inspect])).toEqual([]);
    expect(actionIssues(definition, [])[0]?.message).toContain("unavailable");
    expect(
      actionIssues(chain({ targetId: "123" }), [inspect]).map((i) => i.message)
    ).toEqual([
      'Map the required argument "orderId".',
      'Remove the obsolete argument "targetId".',
    ]);
  });
});
