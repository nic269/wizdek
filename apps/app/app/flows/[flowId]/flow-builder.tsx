"use client";

import "@xyflow/react/dist/style.css";
import "./flow-builder.css";
import { apiClient } from "@repo/api/client";
import {
  Button,
  Check,
  ChevronDown,
  cn,
  Dock,
  DockButton,
  DockSeparator,
  History,
  LoaderCircle,
  Lock,
  NavTabs,
  Play,
  Plus,
  Save,
  ShellHeader,
  Shimmer,
  StateCard,
  TriangleAlert,
} from "@repo/design-system";
import type { FlowDefinition } from "@repo/flows/definition";
import { useQuery } from "@tanstack/react-query";
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
} from "@xyflow/react";
import Link from "next/link";
import {
  type DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { formatTime } from "../../lib/format";
import {
  type Activation,
  ActivationPopover,
  activationLabel,
} from "./activation-popover";
import type { FlowBuilderProps } from "./flow-builder-loader";
import { CANVAS_NODE_TYPE } from "./flow-definition-mapping";
import {
  ConnectedOutputsContext,
  FlowNodeCard,
  NodeIssuesContext,
} from "./flow-node";
import { findFlowAction } from "./function-actions";
import { NodeConfigPanel, NothingSelected } from "./node-config-panel";
import { NodePalette, PALETTE_DRAG_TYPE } from "./node-palette";
import { type RunInput, RunPopover } from "./run-popover";
import {
  type Conflict,
  type FlowEditor,
  outputsOf,
  useFlowEditor,
} from "./use-flow-editor";
import { issueText, ValidationPanel } from "./validation-panel";
import { type ActiveStores, VersionHistory } from "./version-history";

const CANVAS_NODE_TYPES = { [CANVAS_NODE_TYPE]: FlowNodeCard };
const DELETE_KEYS = ["Backspace", "Delete"];
const FIT_VIEW_OPTIONS = { maxZoom: 1, padding: 0.2 };
/** Low enough that a long flow still fits a narrow canvas when framed. */
const MIN_ZOOM = 0.15;
const EMPTY_ACTIVATIONS: Activation[] = [];

type Panel = "palette" | "step" | "valid" | "vers" | null;
type SaveState = "idle" | "done";

/** The inputs the manual trigger asks for when a run starts. */
const triggerInputs = (definition: FlowDefinition): RunInput[] => {
  const trigger = definition.nodes.find(
    (node) => node.type === "trigger.manual"
  );
  const inputs = trigger?.config.inputs;
  return Array.isArray(inputs) ? (inputs as RunInput[]) : [];
};

const conflictText = (conflict: Conflict) => {
  if (conflict.version === null) {
    return "A newer version was saved.";
  }
  const time = conflict.savedAt ? ` at ${formatTime(conflict.savedAt)}` : "";
  return `${conflict.by ?? "Someone"} saved v${conflict.version}${time}.`;
};

function BuilderHeader({
  activateOpen,
  activations,
  editor,
  flowId,
  name,
  onToggleActivate,
}: {
  activateOpen: boolean;
  activations: Activation[];
  editor: FlowEditor;
  flowId: string;
  name: string;
  onToggleActivate: () => void;
}) {
  const live = activations.some(({ status }) => status === "ACTIVE");
  return (
    <ShellHeader
      actions={
        <Button
          aria-expanded={activateOpen}
          aria-haspopup="dialog"
          className="gap-2 px-2.5"
          onClick={onToggleActivate}
          type="button"
          variant="secondary"
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-[7px] rounded-full",
              live ? "bg-wz-green" : "bg-wz-faint"
            )}
          />
          {activationLabel(activations)}
          <ChevronDown className="text-wz-fg-4 size-3.5" />
        </Button>
      }
      crumbs={[
        { label: "Automation" },
        { href: "/flows", label: "Flows" },
        {
          label: <h1 className="truncate text-[14px] font-medium">{name}</h1>,
        },
      ]}
      lead={
        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="bg-wz-border mx-1 h-4 w-px" />
          <NavTabs
            aria-label="Flow sections"
            linkComponent={Link}
            tabs={[
              {
                current: true,
                href: `/flows/${flowId}`,
                key: "editor",
                label: "Editor",
              },
              {
                current: false,
                href: `/flows/${flowId}/runs`,
                key: "runs",
                label: "Runs",
              },
            ]}
            variant="header"
          />
          <span
            className={cn(
              "inline-flex h-5 items-center rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap",
              editor.isDirty
                ? "text-wz-amber-2 bg-[color-mix(in_srgb,var(--wz-amber)_12%,transparent)]"
                : "text-wz-fg-3 bg-wz-raised"
            )}
          >
            {editor.isDirty ? "Unsaved changes" : `v${editor.version} · saved`}
          </span>
        </div>
      }
      linkComponent={Link}
    />
  );
}

const Banners = ({
  canManage,
  conflict,
  onKeepEditing,
  onReload,
}: {
  canManage: boolean;
  conflict: Conflict | null;
  onKeepEditing: () => void;
  onReload: () => void;
}) => (
  <>
    {conflict ? (
      <div
        className="text-wz-amber-3 flex items-center gap-3 border-b border-[color-mix(in_srgb,var(--wz-amber)_22%,transparent)] bg-[color-mix(in_srgb,var(--wz-amber)_8%,transparent)] px-3.5 py-2.5 text-[13px]"
        role="alert"
      >
        <TriangleAlert className="size-4 flex-none" />
        <span className="flex-1">
          <strong className="text-wz-amber-4 font-semibold">
            This flow was changed by someone else.
          </strong>{" "}
          {conflictText(conflict)} Your unsaved changes stay here until you
          choose.
        </span>
        <Button
          className="text-wz-amber-3 h-7"
          onClick={onKeepEditing}
          type="button"
          variant="ghost"
        >
          Keep editing
        </Button>
        <Button
          className="h-7"
          onClick={onReload}
          type="button"
          variant="secondary"
        >
          Reload newer version
        </Button>
      </div>
    ) : null}
    {canManage ? null : (
      <div className="border-wz-line-1 bg-wz-subtle text-wz-fg-3 flex items-center gap-2.5 border-b px-3.5 py-2.5 text-[13px]">
        <Lock className="size-4 flex-none" />
        <span>
          Read-only. You can look around, but editing this flow needs the
          flows:write permission.
        </span>
      </div>
    )}
  </>
);

const BuilderSkeleton = () => (
  <div className="flex flex-1 flex-col" role="status">
    <span className="sr-only">Loading flow</span>
    <div className="border-wz-line-1 flex items-center gap-3 border-b px-3.5 py-3.5">
      <Shimmer className="w-40" />
      <Shimmer className="w-20" />
    </div>
    <div className="bg-wz-inset flex-1" />
  </div>
);

/** The panel beside the canvas: an empty flow opens on the palette. */
const resolvePanel = (
  chosen: Panel | undefined,
  startEmpty: boolean
): Panel => {
  if (chosen !== undefined) {
    return chosen;
  }
  return startEmpty ? "palette" : "step";
};

/** Why Run… is off, shown as its tooltip. */
const runBlockedReason = (canRun: boolean, startsManually: boolean) => {
  if (!canRun) {
    return "Running this flow needs the flows:run permission.";
  }
  return startsManually
    ? undefined
    : "Only a flow with a manual trigger starts from Run….";
};

const SaveLabel = ({
  isDirty,
  isSaving,
  saveState,
  version,
}: {
  isDirty: boolean;
  isSaving: boolean;
  saveState: SaveState;
  version: number;
}) => {
  if (isSaving) {
    return (
      <span className="wz-swap inline-flex items-center gap-1.5">
        <LoaderCircle className="size-[15px] animate-spin" />
        Saving…
      </span>
    );
  }
  if (saveState === "done") {
    return (
      <span className="wz-swap text-wz-green-2 inline-flex items-center gap-1.5">
        <Check className="size-[15px]" />
        Saved v{version}
      </span>
    );
  }
  return (
    <span className="wz-swap inline-flex items-center gap-1.5">
      <Save className="size-[15px]" />
      {isDirty ? "Save version" : "No changes"}
    </span>
  );
};

/** The floating toolbar under the canvas: panels, save and run. */
function EditorDock({
  canManage,
  canSave,
  editor,
  issueCount,
  onSave,
  onToggleRun,
  panel,
  runBlocked,
  runOpen,
  saveState,
  setPanel,
  stepSelected,
}: {
  canManage: boolean;
  canSave: boolean;
  editor: FlowEditor;
  issueCount: number;
  onSave: () => void;
  onToggleRun: () => void;
  panel: Panel;
  runBlocked: string | undefined;
  runOpen: boolean;
  saveState: SaveState;
  setPanel: (panel: Panel) => void;
  stepSelected: boolean;
}) {
  const closedPalette: Panel = stepSelected ? "step" : null;
  return (
    <Dock
      aria-label="Editor"
      className="wz-up absolute inset-x-0 bottom-5 z-15 mx-auto"
    >
      <DockButton
        disabled={!canManage}
        label="Add a step"
        onClick={() =>
          setPanel(panel === "palette" ? closedPalette : "palette")
        }
        pressed={panel === "palette"}
        shortLabel="Add"
      >
        <Plus />
      </DockButton>
      <DockButton
        badge={issueCount > 0 ? issueCount : undefined}
        label="Validation"
        onClick={() => setPanel(panel === "valid" ? null : "valid")}
        pressed={panel === "valid"}
      >
        <TriangleAlert />
      </DockButton>
      <DockButton
        label="Version history"
        onClick={() => setPanel(panel === "vers" ? null : "vers")}
        pressed={panel === "vers"}
        shortLabel="History"
      >
        <History />
      </DockButton>
      <DockSeparator />
      <Button
        aria-busy={editor.isSaving}
        aria-keyshortcuts="Meta+S"
        className="h-[34px] min-w-[124px] rounded-[10px]"
        disabled={!canSave && saveState === "idle"}
        onClick={onSave}
        title={
          editor.isDirty && issueCount > 0
            ? "Fix the flow's problems before saving."
            : undefined
        }
        type="button"
        variant="secondary"
      >
        <SaveLabel
          isDirty={editor.isDirty}
          isSaving={editor.isSaving}
          saveState={saveState}
          version={editor.version}
        />
      </Button>
      <Button
        aria-expanded={runOpen}
        className="h-[34px] rounded-[10px] px-3.5"
        disabled={Boolean(runBlocked)}
        onClick={onToggleRun}
        title={runBlocked}
        type="button"
      >
        <Play className="size-[13px]" />
        Run…
      </Button>
    </Dock>
  );
}

/** Step settings, validation or version history, right of the canvas. */
function RightPanel({
  activeStores,
  canManage,
  editor,
  flowId,
  nodeNames,
  onRestore,
  panel,
  restoredNote,
  setPanel,
}: {
  activeStores: ActiveStores;
  canManage: boolean;
  editor: FlowEditor;
  flowId: string;
  nodeNames: ReadonlyMap<string, string>;
  onRestore: (definition: FlowDefinition, version: number) => void;
  panel: Panel;
  restoredNote: string | null;
  setPanel: (panel: Panel) => void;
}) {
  const selected = editor.selectedNode;
  const close = () => setPanel(null);
  if (panel === "valid") {
    return (
      <ValidationPanel
        issues={editor.issues}
        nodeNames={nodeNames}
        onClose={close}
        onSelectNode={(nodeId) => {
          editor.selectNode(nodeId);
          setPanel("step");
        }}
      />
    );
  }
  if (panel === "vers") {
    return (
      <VersionHistory
        activeStores={activeStores}
        canManage={canManage}
        flowId={flowId}
        isDirty={editor.isDirty}
        onClose={close}
        onRestore={onRestore}
        restoredNote={restoredNote}
        version={editor.version}
      />
    );
  }
  if (panel !== "step") {
    return null;
  }
  if (!selected) {
    return <NothingSelected onClose={close} />;
  }
  return (
    <NodeConfigPanel
      action={findFlowAction(editor.flowActions, selected.data.config)}
      canManage={canManage}
      flowId={flowId}
      issues={editor.issues.filter((issue) => issue.nodeId === selected.id)}
      key={selected.id}
      node={selected}
      nodeType={editor.nodeTypes.find(
        (nodeType) => nodeType.type === selected.data.nodeType
      )}
      onChange={(patch) => editor.updateNode(selected.id, patch)}
      onClose={close}
      onRemove={() => editor.removeNode(selected.id)}
    />
  );
}

function Builder({ canManage, canRun, flowId }: FlowBuilderProps) {
  const editor = useFlowEditor(flowId, canManage);
  const { addStep, isDirty, save } = editor;
  const { fitView, screenToFlowPosition } = useReactFlow();
  const nodesInitialized = useNodesInitialized();
  const [chosenPanel, setPanel] = useState<Panel | undefined>(undefined);
  const [needsFit, setNeedsFit] = useState(true);
  const [run, setRun] = useState<{ storeIds: string[] | null } | null>(null);
  const [activateOpen, setActivateOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [restoredNote, setRestoredNote] = useState<string | null>(null);
  const issueCount = editor.issues.length;

  const activations = useQuery({
    enabled: Boolean(editor.flow),
    queryFn: async () =>
      (await apiClient.flows.activations.list({ flowId })).data,
    queryKey: ["flow-activations", flowId],
  });
  const versions = useQuery({
    enabled: Boolean(editor.flow),
    queryFn: async () => (await apiClient.flows.versions({ flowId })).data,
    queryKey: ["flow-versions", flowId, editor.version],
  });
  const versionNumbers = useMemo(
    () =>
      new Map((versions.data ?? []).map((entry) => [entry.id, entry.version])),
    [versions.data]
  );
  const activeStores = useMemo<ActiveStores>(() => {
    const byVersion = new Map<string, string[]>();
    for (const activation of activations.data ?? []) {
      if (activation.status === "ACTIVE") {
        byVersion.set(activation.flowVersionId, [
          ...(byVersion.get(activation.flowVersionId) ?? []),
          activation.storeName,
        ]);
      }
    }
    return byVersion;
  }, [activations.data]);

  // An empty flow opens on the palette; any other on the step settings.
  const panel = resolvePanel(
    chosenPanel,
    canManage && editor.nodes.length === 0
  );

  // Closing or leaving the page with unsaved changes asks first.
  useEffect(() => {
    if (!isDirty) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const canSave = canManage && isDirty && issueCount === 0 && !editor.isSaving;
  const saveVersion = useCallback(async () => {
    if (!canSave) {
      return;
    }
    if (await save()) {
      setRestoredNote(null);
      setSaveState("done");
      setTimeout(() => setSaveState("idle"), 1600);
    }
  }, [canSave, save]);

  // ⌘S saves a new version.
  useEffect(() => {
    if (!canManage) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveVersion();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canManage, saveVersion]);

  const firstIssueByNode = useMemo(() => {
    const first = new Map<string, string>();
    for (const issue of editor.issues) {
      if (issue.nodeId && !first.has(issue.nodeId)) {
        first.set(issue.nodeId, issueText(issue));
      }
    }
    return first;
  }, [editor.issues]);
  const connectedOutputs = useMemo(() => {
    const byNode = new Map<string, Set<string>>();
    for (const edge of editor.edges) {
      const handles = byNode.get(edge.source) ?? new Set<string>();
      handles.add(edge.sourceHandle ?? "main");
      byNode.set(edge.source, handles);
    }
    return byNode;
  }, [editor.edges]);
  const nodeNames = useMemo(
    () =>
      new Map(
        editor.nodes.map((node) => [
          node.id,
          node.data.name || node.data.nodeType,
        ])
      ),
    [editor.nodes]
  );
  // A branch's edges say which way they go: "true", "false" or a case.
  const edges = useMemo(() => {
    const nodesById = new Map(editor.nodes.map((node) => [node.id, node]));
    return editor.edges.map((edge) => {
      const source = nodesById.get(edge.source);
      const branches = source
        ? outputsOf(source.data.nodeType, source.data.config).length > 1
        : false;
      return {
        ...edge,
        ...(branches ? { label: edge.sourceHandle } : {}),
        ...(edge.sourceHandle === "false" ? { className: "edge-false" } : {}),
      };
    });
  }, [editor.edges, editor.nodes]);

  // Frames the flow once it is measured: on load and after each new step.
  useEffect(() => {
    if (needsFit && nodesInitialized) {
      fitView(FIT_VIEW_OPTIONS);
      setNeedsFit(false);
    }
  }, [fitView, needsFit, nodesInitialized]);

  const selected = editor.selectedNode;
  const lastStep = useMemo(
    () =>
      [...editor.nodes].sort((a, b) => b.position.y - a.position.y)[0] ?? null,
    [editor.nodes]
  );
  const after = selected ?? lastStep;

  const addFromPalette = (entry: string) => {
    addStep(entry, after?.id ?? null);
    setPanel("step");
    setNeedsFit(true);
  };

  const onDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      const entry = event.dataTransfer.getData(PALETTE_DRAG_TYPE);
      if (!(canManage && entry)) {
        return;
      }
      event.preventDefault();
      editor.dropStep(
        entry,
        screenToFlowPosition({ x: event.clientX, y: event.clientY })
      );
      setPanel("step");
    },
    [canManage, editor, screenToFlowPosition]
  );

  if (editor.isLoading) {
    return <BuilderSkeleton />;
  }
  const { flow } = editor;
  if (!flow) {
    return (
      <div className="grid flex-1 place-items-center p-8">
        <StateCard
          actions={
            <Button
              onClick={() => editor.reload()}
              type="button"
              variant="secondary"
            >
              Try again
            </Button>
          }
          icon={<TriangleAlert />}
          title="Couldn't load the flow"
        >
          {editor.error ?? "The flow could not be loaded."}
        </StateCard>
      </div>
    );
  }

  const trigger = editor.definition.nodes.find((node) =>
    node.type.startsWith("trigger.")
  );
  const startsManually = trigger?.type === "trigger.manual";
  const startsByItself =
    trigger?.type === "trigger.webhook" || trigger?.type === "trigger.schedule";
  const runBlocked = runBlockedReason(canRun, startsManually);

  const closePopovers = () => {
    setRun(null);
    setActivateOpen(false);
  };

  return (
    <NodeIssuesContext.Provider value={firstIssueByNode}>
      <ConnectedOutputsContext.Provider value={connectedOutputs}>
        <div className="relative flex min-h-[640px] flex-1 flex-col overflow-hidden">
          <BuilderHeader
            activateOpen={activateOpen}
            activations={activations.data ?? EMPTY_ACTIVATIONS}
            editor={editor}
            flowId={flowId}
            name={flow.name}
            onToggleActivate={() => {
              setRun(null);
              setActivateOpen((open) => !open);
            }}
          />
          <Banners
            canManage={canManage}
            conflict={editor.conflict}
            onKeepEditing={editor.dismissConflict}
            onReload={() => {
              editor.reload();
              setRestoredNote(null);
            }}
          />

          <div className="relative flex min-h-0 flex-1">
            {panel === "palette" && canManage ? (
              <NodePalette
                actions={editor.flowActions}
                actionsError={editor.actionsError}
                afterName={after ? (nodeNames.get(after.id) ?? null) : null}
                hasTrigger={Boolean(trigger)}
                nodeTypes={editor.nodeTypes}
                onAdd={addFromPalette}
                onClose={() => setPanel(null)}
              />
            ) : null}
            <div className="flow-canvas relative min-w-0 flex-1">
              <ReactFlow
                deleteKeyCode={canManage ? DELETE_KEYS : null}
                edges={edges}
                edgesFocusable
                elementsSelectable
                isValidConnection={editor.isValidConnection}
                minZoom={MIN_ZOOM}
                nodes={editor.nodes}
                nodesConnectable={canManage}
                nodesDraggable={canManage}
                nodesFocusable
                nodeTypes={CANVAS_NODE_TYPES}
                onConnect={editor.onConnect}
                onDragOver={(event) => {
                  if (canManage) {
                    event.preventDefault();
                  }
                }}
                onDrop={onDrop}
                onEdgesChange={editor.onEdgesChange}
                onNodeClick={() =>
                  setPanel((current) =>
                    current === "valid" || current === "vers" ? current : "step"
                  )
                }
                onNodesChange={editor.onNodesChange}
                onSelectionChange={({ nodes }) =>
                  editor.setSelectedNodeId(nodes[0]?.id ?? null)
                }
              >
                <Background
                  color="var(--wz-active)"
                  gap={20}
                  size={2}
                  variant={BackgroundVariant.Dots}
                />
              </ReactFlow>
            </div>
            <RightPanel
              activeStores={activeStores}
              canManage={canManage}
              editor={editor}
              flowId={flowId}
              nodeNames={nodeNames}
              onRestore={(definition, restored) => {
                editor.restore(definition);
                setRestoredNote(
                  `Restored v${restored} into the editor. Save to make it the newest version.`
                );
                setNeedsFit(true);
              }}
              panel={panel}
              restoredNote={restoredNote}
              setPanel={setPanel}
            />
          </div>

          {run || activateOpen ? (
            <button
              aria-label="Close dialog"
              className="absolute inset-0 z-31 cursor-default bg-[color-mix(in_srgb,var(--wz-scrim)_25%,transparent)]"
              onClick={closePopovers}
              tabIndex={-1}
              type="button"
            />
          ) : null}

          <EditorDock
            canManage={canManage}
            canSave={canSave}
            editor={editor}
            issueCount={issueCount}
            onSave={saveVersion}
            onToggleRun={() => {
              setActivateOpen(false);
              setRun((open) => (open ? null : { storeIds: null }));
            }}
            panel={panel}
            runBlocked={runBlocked}
            runOpen={Boolean(run)}
            saveState={saveState}
            setPanel={setPanel}
            stepSelected={Boolean(selected)}
          />

          {run ? (
            <RunPopover
              flowId={flowId}
              flowName={flow.name}
              initialStoreIds={run.storeIds}
              inputs={triggerInputs(editor.definition)}
              isDirty={isDirty}
              key={run.storeIds?.join() ?? "all"}
              onClose={() => setRun(null)}
              onRetry={(storeIds) => setRun({ storeIds })}
              organizationId={flow.organizationId}
              version={editor.version}
            />
          ) : null}
          {activateOpen ? (
            <ActivationPopover
              activations={activations.data ?? EMPTY_ACTIVATIONS}
              canManage={canManage}
              flowId={flowId}
              isDirty={isDirty}
              onChanged={() => activations.refetch()}
              onClose={() => setActivateOpen(false)}
              organizationId={flow.organizationId}
              startsByItself={startsByItself}
              version={editor.version}
              versionNumbers={versionNumbers}
            />
          ) : null}
        </div>
      </ConnectedOutputsContext.Provider>
    </NodeIssuesContext.Provider>
  );
}

export function FlowBuilder(props: FlowBuilderProps) {
  return (
    <ReactFlowProvider>
      <Builder {...props} />
    </ReactFlowProvider>
  );
}
