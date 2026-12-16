"use client";

import {
  apiClient,
  getApiErrorCode,
  getApiErrorMessage,
} from "@repo/api/client";
import { toast } from "@repo/design-system";
import {
  type FlowDefinition,
  type FlowIssue,
  flowDefinitionSchema,
  resolveOutputs,
  validateFlowDefinition,
} from "@repo/flows/definition";
import { useQuery } from "@tanstack/react-query";
import {
  addEdge,
  type Connection,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { refuseConnection } from "./connection-rules";
import {
  CANVAS_NODE_TYPE,
  type CanvasEdge,
  type CanvasNode,
  canvasToDefinition,
  createEdgeId,
  createNodeId,
  definitionToCanvas,
} from "./flow-definition-mapping";
import { edgesWithout, moveStep } from "./flow-outline";
import {
  actionIssues,
  type FlowAction,
  FUNCTION_ACTION,
  paletteActionId,
} from "./function-actions";
import { createStartingConfig, specsByType } from "./node-defaults";

export type Flow = Awaited<
  ReturnType<typeof apiClient.flows.get>
>["data"]["flow"];
export type NodeType = Awaited<
  ReturnType<typeof apiClient.flows.nodeTypes>
>["data"][number];

const EMPTY_ACTIONS: FlowAction[] = [];
const EMPTY: FlowDefinition = { edges: [], nodes: [], schemaVersion: 1 };

const isTriggerType = (nodeType: string) =>
  specsByType.get(nodeType)?.category === "trigger";

/** Output handles of a node, falling back to none while its config is invalid. */
export const outputsOf = (
  nodeType: string,
  config: Record<string, unknown>
): readonly string[] => {
  const spec = specsByType.get(nodeType);
  if (!spec) {
    return [];
  }
  if (typeof spec.outputs !== "function") {
    return spec.outputs;
  }
  const parsed = spec.configSchema.safeParse(config);
  return parsed.success ? resolveOutputs(spec, parsed.data) : [];
};

/** The same, for a step on the canvas. */
export const outputsOfNode = (node: CanvasNode) =>
  outputsOf(node.data.nodeType, node.data.config);

export interface Conflict {
  by: string | null;
  savedAt: Date | null;
  version: number | null;
}

/** Vertical distance between a step and the one it leads to. */
const STEP_GAP = 110;
/** A branch starts a little lower and this far apart. */
const BRANCH_GAP = { x: 340, y: 130 };
const FIRST_STEP = { x: 330, y: 32 };

/** Every node reachable from the given ones, themselves included. */
const downstreamOf = (
  starts: readonly string[],
  edges: readonly CanvasEdge[]
): Set<string> => {
  const seen = new Set<string>();
  const queue = [...starts];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    if (!seen.has(id)) {
      seen.add(id);
      for (const edge of edges) {
        if (edge.source === id) {
          queue.push(edge.target);
        }
      }
    }
  }
  return seen;
};

/**
 * Where a new step goes and how the edges change around it. Without a step
 * to follow it goes after the lowest one; on a step with several outputs it
 * takes the first free one.
 */
export const placeStep = ({
  afterHandle,
  afterNodeId,
  edges,
  isTrigger,
  newId,
  newOutputs,
  nodes,
}: {
  /** The output of `afterNodeId` to follow; else its first free one. */
  afterHandle?: string | undefined;
  afterNodeId: string | null;
  edges: CanvasEdge[];
  isTrigger: boolean;
  newId: string;
  newOutputs: readonly string[];
  nodes: CanvasNode[];
}): {
  edges: CanvasEdge[];
  nodes: CanvasNode[];
  position: { x: number; y: number };
} => {
  if (nodes.length === 0) {
    return { edges, nodes, position: FIRST_STEP };
  }
  if (isTrigger) {
    const targeted = new Set(edges.map((edge) => edge.target));
    const [top] = nodes
      .filter((node) => !targeted.has(node.id))
      .sort((a, b) => a.position.y - b.position.y);
    const [first] = nodes;
    const anchor = top ?? first;
    const [handle] = newOutputs;
    return {
      edges:
        top && handle
          ? [
              ...edges,
              {
                id: createEdgeId(newId, handle, top.id),
                source: newId,
                sourceHandle: handle,
                target: top.id,
              },
            ]
          : edges,
      nodes,
      position: {
        x: anchor?.position.x ?? FIRST_STEP.x,
        y: (anchor?.position.y ?? FIRST_STEP.y) - STEP_GAP,
      },
    };
  }
  const after =
    nodes.find((node) => node.id === afterNodeId) ??
    [...nodes].sort((a, b) => b.position.y - a.position.y)[0];
  if (!after) {
    return { edges, nodes, position: FIRST_STEP };
  }
  const outputs = outputsOf(after.data.nodeType, after.data.config);
  const chosen =
    afterHandle && outputs.includes(afterHandle) ? afterHandle : undefined;
  const handle =
    chosen ??
    outputs.find(
      (output) =>
        !edges.some(
          (edge) => edge.source === after.id && edge.sourceHandle === output
        )
    ) ??
    outputs[0];
  if (!handle) {
    return {
      edges,
      nodes,
      position: {
        x: after.position.x,
        y: after.position.y + STEP_GAP,
      },
    };
  }
  const position =
    outputs.length > 1
      ? {
          x:
            after.position.x +
            (outputs.indexOf(handle) - (outputs.length - 1) / 2) * BRANCH_GAP.x,
          y: after.position.y + BRANCH_GAP.y,
        }
      : { x: after.position.x, y: after.position.y + STEP_GAP };
  const displaced = edges.filter(
    (edge) => edge.source === after.id && edge.sourceHandle === handle
  );
  const [newHandle] = newOutputs;
  const moved = newHandle ? displaced : [];
  const shifted = downstreamOf(
    moved.map((edge) => edge.target),
    edges
  );
  return {
    edges: [
      ...edges.filter((edge) => !moved.includes(edge)),
      {
        id: createEdgeId(after.id, handle, newId),
        source: after.id,
        sourceHandle: handle,
        target: newId,
      },
      ...moved.map((edge) => ({
        id: createEdgeId(newId, newHandle as string, edge.target),
        source: newId,
        sourceHandle: newHandle as string,
        target: edge.target,
      })),
    ],
    nodes: nodes.map((node) =>
      shifted.has(node.id)
        ? {
            ...node,
            position: { x: node.position.x, y: node.position.y + STEP_GAP },
          }
        : node
    ),
    position,
  };
};

/**
 * Holds the flow being edited. The canvas state is the flow definition in
 * another shape, so "unsaved" simply means the two no longer match.
 */
export const useFlowEditor = (flowId: string, canManage: boolean) => {
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<CanvasEdge>([]);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [nodeTypes, setNodeTypes] = useState<NodeType[]>([]);
  const organizationId = flow?.organizationId;
  const catalog = useQuery({
    enabled: Boolean(organizationId),
    queryFn: async () =>
      (
        await apiClient.functions.listFlowActions({
          organizationId: organizationId ?? "",
        })
      ).data,
    queryKey: ["flow-function-actions", organizationId],
    // Publishing in a second tab updates the palette without losing draft edits.
    refetchOnWindowFocus: true,
  });
  const flowActions = catalog.data ?? EMPTY_ACTIONS;
  const [version, setVersion] = useState(0);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [saved, setSaved] = useState(JSON.stringify(EMPTY));
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  /** The newer version someone else saved, once a save hit a conflict. */
  const [conflict, setConflict] = useState<Conflict | null>(null);

  const load = useCallback(async () => {
    const { data } = await apiClient.flows.get({ flowId });
    const parsed = flowDefinitionSchema.safeParse(data.version?.definition);
    const definition = parsed.success ? parsed.data : EMPTY;
    const canvas = definitionToCanvas(definition);
    setFlow(data.flow);
    setVersion(data.version?.version ?? 0);
    setSavedAt(data.version ? new Date(data.version.createdAt) : null);
    setNodes(canvas.nodes);
    setEdges(canvas.edges);
    setSaved(JSON.stringify(definition));
    setSelectedNodeId(null);
    setConflict(null);
    const types = await apiClient.flows.nodeTypes({
      organizationId: data.flow.organizationId,
    });
    setNodeTypes(types.data);
    setError(null);
  }, [flowId, setEdges, setNodes]);
  useEffect(() => {
    load()
      .catch((cause: unknown) =>
        setError(getApiErrorMessage(cause, "Could not load the flow."))
      )
      .finally(() => setIsLoading(false));
  }, [load]);

  const definition = useMemo(
    () => canvasToDefinition(nodes, edges),
    [edges, nodes]
  );
  const isDirty = JSON.stringify(definition) !== saved;
  const issues = useMemo<FlowIssue[]>(
    () => [
      ...validateFlowDefinition(definition, specsByType.values()).issues,
      ...actionIssues(definition, flowActions),
    ],
    [definition, flowActions]
  );

  const isValidConnection = useCallback(
    (connection: Connection | CanvasEdge) =>
      refuseConnection(connection, edges, (nodeId) =>
        isTriggerType(
          nodes.find((node) => node.id === nodeId)?.data.nodeType ?? ""
        )
      ) === null,
    [edges, nodes]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!(canManage && isValidConnection(connection))) {
        return;
      }
      const sourceHandle = connection.sourceHandle ?? "main";
      setEdges((current) =>
        addEdge(
          {
            ...connection,
            id: createEdgeId(
              connection.source,
              sourceHandle,
              connection.target
            ),
            sourceHandle,
          },
          current
        )
      );
    },
    [canManage, isValidConnection, setEdges]
  );

  /**
   * Adds a step after another, as the palette does: the new step takes over
   * where the other one led, and the steps below move down to make room. A
   * trigger goes on top and leads into the first step.
   */
  const addStep = useCallback(
    (entry: string, afterNodeId: string | null, afterHandle?: string) => {
      const action = flowActions.find(
        (candidate) => paletteActionId(candidate) === entry
      );
      const nodeType = action ? FUNCTION_ACTION : entry;
      const spec = specsByType.get(nodeType);
      if (!spec || (nodeType === FUNCTION_ACTION && !action)) {
        return;
      }
      const config = action
        ? { actionKey: action.key, functionId: action.functionId, params: {} }
        : createStartingConfig(nodeType);
      const id = createNodeId(nodeType, new Set(nodes.map((node) => node.id)));
      const placed = placeStep({
        afterHandle,
        afterNodeId,
        edges,
        isTrigger: isTriggerType(nodeType),
        newId: id,
        newOutputs: outputsOf(nodeType, config),
        nodes,
      });
      setNodes([
        ...placed.nodes.map((node) => ({ ...node, selected: false })),
        {
          data: {
            config,
            name: (action?.label ?? spec.label).slice(0, 120),
            nodeType,
          },
          id,
          position: placed.position,
          selected: true,
          type: CANVAS_NODE_TYPE,
        },
      ]);
      setEdges(placed.edges);
      setSelectedNodeId(id);
    },
    [edges, flowActions, nodes, setEdges, setNodes]
  );

  /** Drops a step where it was let go, connected to nothing. */
  const dropStep = useCallback(
    (entry: string, position: { x: number; y: number }) => {
      const action = flowActions.find(
        (candidate) => paletteActionId(candidate) === entry
      );
      const nodeType = action ? FUNCTION_ACTION : entry;
      const spec = specsByType.get(nodeType);
      if (!spec || (nodeType === FUNCTION_ACTION && !action)) {
        return;
      }
      const config = action
        ? { actionKey: action.key, functionId: action.functionId, params: {} }
        : createStartingConfig(nodeType);
      setNodes((current) => {
        const id = createNodeId(
          nodeType,
          new Set(current.map((node) => node.id))
        );
        setSelectedNodeId(id);
        return [
          ...current.map((node) => ({ ...node, selected: false })),
          {
            data: {
              config,
              name: (action?.label ?? spec.label).slice(0, 120),
              nodeType,
            },
            id,
            position,
            selected: true,
            type: CANVAS_NODE_TYPE,
          },
        ];
      });
    },
    [flowActions, setNodes]
  );

  /** Puts an earlier version on the canvas; saving makes it the newest. */
  const restore = useCallback(
    (restored: FlowDefinition) => {
      const canvas = definitionToCanvas(restored);
      setNodes(canvas.nodes);
      setEdges(canvas.edges);
      setSelectedNodeId(null);
    },
    [setEdges, setNodes]
  );

  const updateNode = useCallback(
    (
      nodeId: string,
      patch: { config?: Record<string, unknown>; name?: string }
    ) => {
      setNodes((current) =>
        current.map((node) =>
          node.id === nodeId
            ? { ...node, data: { ...node.data, ...patch } }
            : node
        )
      );
    },
    [setNodes]
  );

  const removeNode = useCallback(
    (nodeId: string) => {
      setNodes((current) => current.filter((node) => node.id !== nodeId));
      setEdges((current) =>
        current.filter(
          (edge) => edge.source !== nodeId && edge.target !== nodeId
        )
      );
      setSelectedNodeId(null);
    },
    [setEdges, setNodes]
  );

  /** Removes a step, joining the step before it to the steps after it. */
  const removeStep = useCallback(
    (nodeId: string) => {
      setEdges(edgesWithout(nodes, edges, nodeId, outputsOfNode));
      setNodes((current) => current.filter((node) => node.id !== nodeId));
      setSelectedNodeId(null);
    },
    [edges, nodes, setEdges, setNodes]
  );

  /** Trades a step's place with its neighbour on the path, when it can. */
  const moveStepTo = useCallback(
    (nodeId: string, direction: "down" | "up") => {
      const moved = moveStep(nodes, edges, nodeId, direction, outputsOfNode);
      if (moved) {
        setNodes(moved.nodes);
        setEdges(moved.edges);
      }
    },
    [edges, nodes, setEdges, setNodes]
  );

  const selectNode = useCallback(
    (nodeId: string | null) => {
      setSelectedNodeId(nodeId);
      setNodes((current) =>
        current.map((node) => ({ ...node, selected: node.id === nodeId }))
      );
    },
    [setNodes]
  );

  const save = useCallback(async () => {
    setError(null);
    setIsSaving(true);
    try {
      const { data } = await apiClient.flows.saveVersion({
        baseVersion: version,
        definition,
        flowId,
      });
      setFlow(data.flow);
      setVersion(data.version.version);
      setSavedAt(new Date(data.version.createdAt));
      setSaved(JSON.stringify(definition));
      return true;
    } catch (cause) {
      if (getApiErrorCode(cause) === "CONFLICT") {
        // Local edits stay on the canvas until the user chooses to reload.
        const newest = await apiClient.flows
          .versions({ flowId })
          .then(({ data }) => data[0])
          .catch(() => undefined);
        setConflict({
          by: newest?.createdByName ?? null,
          savedAt: newest ? new Date(newest.createdAt) : null,
          version: newest?.version ?? null,
        });
      } else {
        toast.error("Couldn't save the flow", {
          description: getApiErrorMessage(cause, "Try again in a moment."),
        });
      }
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [definition, flowId, version]);

  return {
    actionsError: catalog.error
      ? getApiErrorMessage(catalog.error, "Could not load function actions.")
      : null,
    addStep,
    conflict,
    definition,
    dismissConflict: () => setConflict(null),
    dropStep,
    edges,
    error,
    flow,
    flowActions,
    isDirty,
    isLoading: isLoading || catalog.isLoading,
    isSaving,
    issues,
    isValidConnection,
    nodes,
    nodeTypes,
    onConnect,
    onEdgesChange,
    onNodesChange,
    reload: () =>
      load().catch((cause: unknown) =>
        toast.error("Couldn't reload the flow", {
          description: getApiErrorMessage(cause, "Try again in a moment."),
        })
      ),
    restore,
    removeNode,
    removeStep,
    moveStep: moveStepTo,
    save,
    savedAt,
    selectedNode: nodes.find((node) => node.id === selectedNodeId) ?? null,
    selectNode,
    setSelectedNodeId,
    updateNode,
    version,
  };
};

export type FlowEditor = ReturnType<typeof useFlowEditor>;
