import { describe, expect, it } from "vitest";
import {
  CANVAS_NODE_TYPE,
  type CanvasEdge,
  type CanvasNode,
} from "./flow-definition-mapping";
import {
  canMove,
  edgesWithout,
  moveStep,
  type OutlineRow,
  outlineRows,
} from "./flow-outline";

const node = (id: string, y: number, x = 330): CanvasNode => ({
  data: { config: {}, name: id, nodeType: id.split("-")[0] ?? id },
  id,
  position: { x, y },
  type: CANVAS_NODE_TYPE,
});

const edge = (source: string, handle: string, target: string): CanvasEdge => ({
  id: `${source}-${handle}-${target}`,
  source,
  sourceHandle: handle,
  target,
});

// Branches have two ways out; every other step has one.
const outputs = (step: CanvasNode) =>
  step.data.nodeType === "if" ? ["true", "false"] : ["main"];

const shape = (rows: OutlineRow[]) =>
  rows.map((row) => {
    if (row.kind === "step" || row.kind === "join") {
      return `${row.depth}:${row.kind}:${row.node.id}`;
    }
    if (row.kind === "branch") {
      return `${row.depth}:branch:${row.label}${row.empty ? ":empty" : ""}`;
    }
    return `${row.depth}:${row.end ? "end" : "gap"}:${row.slot.afterId}`;
  });

const ids = (edges: CanvasEdge[]) => edges.map(({ id }) => id).sort();

describe("the flow outline", () => {
  it("lists a straight flow top to bottom with room between steps", () => {
    const nodes = [
      node("trigger-1", 0),
      node("tag-1", 100),
      node("mail-1", 200),
    ];
    const edges = [
      edge("trigger-1", "main", "tag-1"),
      edge("tag-1", "main", "mail-1"),
    ];
    expect(shape(outlineRows(nodes, edges, outputs))).toEqual([
      "0:step:trigger-1",
      "0:gap:trigger-1",
      "0:step:tag-1",
      "0:gap:tag-1",
      "0:step:mail-1",
      "0:end:mail-1",
    ]);
  });

  it("indents each way out of a branch under it, empty ways included", () => {
    const nodes = [
      node("trigger-1", 0),
      node("if-1", 100),
      node("tag-1", 200, 200),
    ];
    const edges = [
      edge("trigger-1", "main", "if-1"),
      edge("if-1", "true", "tag-1"),
    ];
    expect(shape(outlineRows(nodes, edges, outputs))).toEqual([
      "0:step:trigger-1",
      "0:gap:trigger-1",
      "0:step:if-1",
      "1:branch:true",
      "1:step:tag-1",
      "1:end:tag-1",
      "1:branch:false:empty",
    ]);
  });

  it("lists a step two paths share once, and marks the second path", () => {
    const nodes = [
      node("trigger-1", 0),
      node("if-1", 100),
      node("mail-1", 300),
    ];
    const edges = [
      edge("trigger-1", "main", "if-1"),
      edge("if-1", "true", "mail-1"),
      edge("if-1", "false", "mail-1"),
    ];
    expect(shape(outlineRows(nodes, edges, outputs))).toEqual([
      "0:step:trigger-1",
      "0:gap:trigger-1",
      "0:step:if-1",
      "1:branch:true",
      "1:step:mail-1",
      "1:end:mail-1",
      "1:branch:false",
      "1:join:mail-1",
    ]);
  });

  it("keeps a step nothing leads to as its own path", () => {
    const nodes = [node("trigger-1", 0), node("tag-1", 300)];
    expect(shape(outlineRows(nodes, [], outputs))).toEqual([
      "0:step:trigger-1",
      "0:end:trigger-1",
      "0:step:tag-1",
      "0:end:tag-1",
    ]);
  });
});

describe("moving a step", () => {
  const nodes = [
    node("trigger-1", 0),
    node("tag-1", 100),
    node("mail-1", 200),
    node("note-1", 300),
  ];
  const edges = [
    edge("trigger-1", "main", "tag-1"),
    edge("tag-1", "main", "mail-1"),
    edge("mail-1", "main", "note-1"),
  ];

  it("trades places with the step above and rewires both", () => {
    const moved = moveStep(nodes, edges, "mail-1", "up", outputs);
    expect(moved && ids(moved.edges)).toEqual([
      "mail-1-main-tag-1",
      "tag-1-main-note-1",
      "trigger-1-main-mail-1",
    ]);
    const y = (id: string) =>
      moved?.nodes.find((candidate) => candidate.id === id)?.position.y;
    expect([y("mail-1"), y("tag-1")]).toEqual([100, 200]);
  });

  it("moving down is the step below moving up", () => {
    expect(moveStep(nodes, edges, "tag-1", "down", outputs)).toEqual(
      moveStep(nodes, edges, "mail-1", "up", outputs)
    );
  });

  it("never passes the trigger or the ends of a path", () => {
    expect(canMove(nodes, edges, "tag-1", outputs)).toEqual({
      down: true,
      up: false,
    });
    expect(canMove(nodes, edges, "note-1", outputs)).toEqual({
      down: false,
      up: true,
    });
    expect(moveStep(nodes, edges, "tag-1", "up", outputs)).toBeNull();
  });

  it("keeps branches and the steps right under them in place", () => {
    const branching = [
      node("trigger-1", 0),
      node("if-1", 100),
      node("tag-1", 200),
    ];
    const links = [
      edge("trigger-1", "main", "if-1"),
      edge("if-1", "true", "tag-1"),
    ];
    expect(canMove(branching, links, "tag-1", outputs)).toEqual({
      down: false,
      up: false,
    });
    expect(canMove(branching, links, "if-1", outputs)).toEqual({
      down: false,
      up: false,
    });
  });
});

describe("deleting a step", () => {
  it("joins the step before it to the steps after it", () => {
    const nodes = [
      node("trigger-1", 0),
      node("tag-1", 100),
      node("mail-1", 200),
    ];
    const edges = [
      edge("trigger-1", "main", "tag-1"),
      edge("tag-1", "main", "mail-1"),
    ];
    expect(ids(edgesWithout(nodes, edges, "tag-1", outputs))).toEqual([
      "trigger-1-main-mail-1",
    ]);
  });

  it("keeps the way into a branch when the step was on it", () => {
    const nodes = [node("if-1", 0), node("tag-1", 100), node("mail-1", 200)];
    const edges = [
      edge("if-1", "true", "tag-1"),
      edge("tag-1", "main", "mail-1"),
    ];
    expect(ids(edgesWithout(nodes, edges, "tag-1", outputs))).toEqual([
      "if-1-true-mail-1",
    ]);
  });

  it("drops the edges of a branch without joining its ways", () => {
    const nodes = [node("trigger-1", 0), node("if-1", 100), node("tag-1", 200)];
    const edges = [
      edge("trigger-1", "main", "if-1"),
      edge("if-1", "true", "tag-1"),
    ];
    expect(edgesWithout(nodes, edges, "if-1", outputs)).toEqual([]);
  });
});
