import {
  type CanvasEdge,
  type CanvasNode,
  createEdgeId,
} from "./flow-definition-mapping";

/** A node's output handles: one for a plain step, one per way for a branch. */
export type OutputsOf = (node: CanvasNode) => readonly string[];

/** Where a new step goes: after a step, on one of its outputs. */
export interface Slot {
  afterId: string;
  handle: string;
}

export type OutlineRow =
  | { depth: number; kind: "step"; node: CanvasNode }
  /** The head of one way out of an If or Switch; `empty` when nothing follows. */
  | { depth: number; empty: boolean; kind: "branch"; label: string; slot: Slot }
  /** Room to add a step; `end` closes a path. */
  | { depth: number; end: boolean; kind: "gap"; slot: Slot }
  /** A step already shown higher up, where two paths meet. */
  | { depth: number; kind: "join"; node: CanvasNode };

const byHeight = (a: CanvasNode, b: CanvasNode) =>
  a.position.y - b.position.y || a.position.x - b.position.x;

/**
 * The flow as a list read top to bottom: each path from the steps nothing
 * leads into, the ways out of a branch indented under it. A step two paths
 * share is listed once, where it is first reached.
 */
export const outlineRows = (
  nodes: readonly CanvasNode[],
  edges: readonly CanvasEdge[],
  outputsOf: OutputsOf
): OutlineRow[] => {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const targeted = new Set(edges.map((edge) => edge.target));
  const rows: OutlineRow[] = [];
  const seen = new Set<string>();
  const next = (id: string, handle: string) =>
    edges
      .filter((edge) => edge.source === id && edge.sourceHandle === handle)
      .map((edge) => byId.get(edge.target))
      .filter((node): node is CanvasNode => node !== undefined)
      .sort(byHeight);

  const visit = (node: CanvasNode, depth: number) => {
    if (seen.has(node.id)) {
      rows.push({ depth, kind: "join", node });
      return;
    }
    seen.add(node.id);
    rows.push({ depth, kind: "step", node });
    const outputs = outputsOf(node);
    if (outputs.length === 1) {
      const [handle] = outputs as [string];
      const following = next(node.id, handle);
      rows.push({
        depth,
        end: following.length === 0,
        kind: "gap",
        slot: { afterId: node.id, handle },
      });
      for (const target of following) {
        visit(target, depth);
      }
      return;
    }
    for (const handle of outputs) {
      const following = next(node.id, handle);
      rows.push({
        depth: depth + 1,
        empty: following.length === 0,
        kind: "branch",
        label: handle,
        slot: { afterId: node.id, handle },
      });
      for (const target of following) {
        visit(target, depth + 1);
      }
    }
  };

  for (const root of nodes
    .filter(({ id }) => !targeted.has(id))
    .sort(byHeight)) {
    visit(root, 0);
  }
  // Steps only reachable through a loop have no root; list them last.
  for (const node of [...nodes].sort(byHeight)) {
    if (!seen.has(node.id)) {
      visit(node, 0);
    }
  }
  return rows;
};

const into = (edges: readonly CanvasEdge[], id: string) =>
  edges.filter((edge) => edge.target === id);
const outOf = (edges: readonly CanvasEdge[], id: string) =>
  edges.filter((edge) => edge.source === id);

const link = (source: string, handle: string, target: string): CanvasEdge => ({
  id: createEdgeId(source, handle, target),
  source,
  sourceHandle: handle,
  target,
});

/**
 * The step before `id` that it can trade places with: a plain step with one
 * way in, leading only to `id`. Triggers and branches stay where they are.
 */
const swappablePredecessor = (
  nodes: readonly CanvasNode[],
  edges: readonly CanvasEdge[],
  id: string,
  outputsOf: OutputsOf
) => {
  const node = nodes.find((candidate) => candidate.id === id);
  const incoming = into(edges, id);
  if (!node || incoming.length !== 1 || outputsOf(node).length !== 1) {
    return null;
  }
  const [entry] = incoming as [CanvasEdge];
  const before = nodes.find((candidate) => candidate.id === entry.source);
  if (
    !before ||
    outputsOf(before).length !== 1 ||
    into(edges, before.id).length !== 1 ||
    outOf(edges, before.id).length !== 1
  ) {
    return null;
  }
  return before;
};

/** The step after `id` that can trade places with it, if any. */
const swappableSuccessor = (
  nodes: readonly CanvasNode[],
  edges: readonly CanvasEdge[],
  id: string,
  outputsOf: OutputsOf
) => {
  const outgoing = outOf(edges, id);
  if (outgoing.length !== 1) {
    return null;
  }
  const [exit] = outgoing as [CanvasEdge];
  return swappablePredecessor(nodes, edges, exit.target, outputsOf)?.id === id
    ? (nodes.find((candidate) => candidate.id === exit.target) ?? null)
    : null;
};

export const canMove = (
  nodes: readonly CanvasNode[],
  edges: readonly CanvasEdge[],
  id: string,
  outputsOf: OutputsOf
) => ({
  down: swappableSuccessor(nodes, edges, id, outputsOf) !== null,
  up: swappablePredecessor(nodes, edges, id, outputsOf) !== null,
});

/**
 * Moves a step one place up or down its path by trading places with its
 * neighbour; the edges around the two are rewired and their positions
 * swapped. Returns null when the step can't move that way.
 */
export const moveStep = (
  nodes: readonly CanvasNode[],
  edges: readonly CanvasEdge[],
  id: string,
  direction: "down" | "up",
  outputsOf: OutputsOf
): { edges: CanvasEdge[]; nodes: CanvasNode[] } | null => {
  const lower =
    direction === "up"
      ? nodes.find((node) => node.id === id)
      : swappableSuccessor(nodes, edges, id, outputsOf);
  if (!lower) {
    return null;
  }
  const upper = swappablePredecessor(nodes, edges, lower.id, outputsOf);
  if (!upper) {
    return null;
  }
  const [entry] = into(edges, upper.id) as [CanvasEdge];
  const [between] = into(edges, lower.id) as [CanvasEdge];
  const exits = outOf(edges, lower.id);
  const upperHandle = between.sourceHandle ?? "main";
  const lowerHandle = outputsOf(lower)[0] ?? "main";
  const replaced = new Set([entry, between, ...exits]);
  return {
    edges: [
      ...edges.filter((edge) => !replaced.has(edge)),
      link(entry.source, entry.sourceHandle ?? "main", lower.id),
      link(lower.id, lowerHandle, upper.id),
      ...exits.map((exit) => link(upper.id, upperHandle, exit.target)),
    ],
    nodes: nodes.map((node) => {
      if (node.id === upper.id) {
        return { ...node, position: lower.position };
      }
      if (node.id === lower.id) {
        return { ...node, position: upper.position };
      }
      return node;
    }),
  };
};

/**
 * The edges once a step is gone. A plain step with one way in hands its
 * followers to the step before it, so the path stays joined.
 */
export const edgesWithout = (
  nodes: readonly CanvasNode[],
  edges: readonly CanvasEdge[],
  id: string,
  outputsOf: OutputsOf
): CanvasEdge[] => {
  const node = nodes.find((candidate) => candidate.id === id);
  const incoming = into(edges, id);
  const kept = edges.filter((edge) => edge.source !== id && edge.target !== id);
  if (!node || incoming.length !== 1 || outputsOf(node).length !== 1) {
    return kept;
  }
  const [entry] = incoming as [CanvasEdge];
  const handle = entry.sourceHandle ?? "main";
  const bridged = outOf(edges, id)
    .map((exit) => link(entry.source, handle, exit.target))
    .filter((edge) => !kept.some(({ id: existing }) => existing === edge.id));
  return [...kept, ...bridged];
};
