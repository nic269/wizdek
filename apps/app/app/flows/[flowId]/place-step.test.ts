import { describe, expect, it } from "vitest";
import {
  CANVAS_NODE_TYPE,
  type CanvasEdge,
  type CanvasNode,
} from "./flow-definition-mapping";
import { placeStep } from "./use-flow-editor";

const node = (
  id: string,
  nodeType: string,
  y: number,
  config: Record<string, unknown> = {}
): CanvasNode => ({
  data: { config, name: id, nodeType },
  id,
  position: { x: 330, y },
  type: CANVAS_NODE_TYPE,
});

const edge = (source: string, sourceHandle: string, target: string) => ({
  id: `${source}-${sourceHandle}-${target}`,
  source,
  sourceHandle,
  target,
});

describe("placing a new step", () => {
  it("goes first on an empty canvas", () => {
    const placed = placeStep({
      afterNodeId: null,
      edges: [],
      isTrigger: true,
      newId: "manual-1",
      newOutputs: ["main"],
      nodes: [],
    });
    expect(placed.position).toEqual({ x: 330, y: 32 });
    expect(placed.edges).toEqual([]);
  });

  it("slots in after a step and pushes the steps below down", () => {
    const nodes = [
      node("manual-1", "trigger.manual", 32),
      node("addTags-1", "shopify.addTags", 142),
    ];
    const edges: CanvasEdge[] = [edge("manual-1", "main", "addTags-1")];
    const placed = placeStep({
      afterNodeId: "manual-1",
      edges,
      isTrigger: false,
      newId: "findOrder-1",
      newOutputs: ["main"],
      nodes,
    });
    expect(placed.position).toEqual({ x: 330, y: 142 });
    expect(placed.edges.map(({ id }) => id).sort()).toEqual([
      "findOrder-1-main-addTags-1",
      "manual-1-main-findOrder-1",
    ]);
    expect(placed.nodes.find(({ id }) => id === "addTags-1")?.position.y).toBe(
      252
    );
  });

  it("follows the lowest step when none is chosen", () => {
    const placed = placeStep({
      afterNodeId: null,
      edges: [],
      isTrigger: false,
      newId: "addTags-1",
      newOutputs: ["main"],
      nodes: [node("manual-1", "trigger.manual", 32)],
    });
    expect(placed.edges).toEqual([edge("manual-1", "main", "addTags-1")]);
  });

  it("puts a new trigger on top, leading into the first step", () => {
    const placed = placeStep({
      afterNodeId: null,
      edges: [],
      isTrigger: true,
      newId: "manual-1",
      newOutputs: ["main"],
      nodes: [node("addTags-1", "shopify.addTags", 142)],
    });
    expect(placed.position).toEqual({ x: 330, y: 32 });
    expect(placed.edges).toEqual([edge("manual-1", "main", "addTags-1")]);
  });
});
