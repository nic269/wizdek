"use client";

import "@xyflow/react/dist/style.css";
import "../../flow-builder.css";
import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  buttonVariants,
  CircleCheck,
  CircleHelp,
  CircleX,
  ContextChip,
  cn,
  EnvTag,
  ErrorAlert,
  Layers,
  ListTree,
  notifyAction,
  SegmentedControl,
  ShellHeader,
  Shimmer,
  StatusBadge,
  Workflow,
} from "@repo/design-system";
import { flowDefinitionSchema } from "@repo/flows/definition";
import { useQueryClient } from "@tanstack/react-query";
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
} from "@xyflow/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useMemo,
  useState,
} from "react";
import { formatDuration, formatWhen } from "../../../../lib/format";
import { isRunActive } from "../../../../lib/queries";
import {
  CANVAS_NODE_TYPE,
  type CanvasEdge,
  definitionToCanvas,
} from "../../flow-definition-mapping";
import {
  FlowNodeCard,
  type NodeRunOverlay,
  RunOverlayContext,
} from "../../flow-node";
import { type ItemFilter, RunItemsPanel } from "./run-items-panel";
import { RunTimeline } from "./run-timeline";
import type { RunTraceProps } from "./run-trace-loader";
import { errorText, orderSteps, sumOf, totalCounts } from "./trace-model";
import { type RunDetail, runQueryKey, useRunPolling } from "./use-run-polling";

const CANVAS_NODE_TYPES = { [CANVAS_NODE_TYPE]: FlowNodeCard };
const FIT_VIEW_OPTIONS = { maxZoom: 1, padding: 0.12 };
const ITEM_FILTERS = new Set<ItemFilter>([
  "ALL",
  "UNKNOWN",
  "FAILED",
  "SUCCEEDED",
]);

type View = "timeline" | "canvas";

const EDGE_COLOURS = {
  branch: {
    border: "var(--alert-info-border)",
    ink: "var(--status-info-fg)",
    stroke: "var(--status-info-dot)",
  },
  idle: {
    border: "var(--input)",
    ink: "var(--muted-foreground)",
    stroke: undefined,
  },
  main: {
    border: "color-mix(in srgb, var(--status-success-dot) 35%, transparent)",
    ink: "var(--status-success-fg)",
    stroke: "var(--status-success-dot)",
  },
} as const;

/** An edge of the trace, coloured and labelled by the items that took it. */
const traceEdge = (edge: CanvasEdge, detail: RunDetail): CanvasEdge => {
  const handle = edge.sourceHandle ?? "main";
  const travelled = detail.nodes[edge.source]?.emitted[handle] ?? 0;
  let colours: (typeof EDGE_COLOURS)[keyof typeof EDGE_COLOURS] =
    EDGE_COLOURS.idle;
  if (travelled > 0) {
    colours =
      handle === "main" || handle === "false"
        ? EDGE_COLOURS.main
        : EDGE_COLOURS.branch;
  }
  return {
    ...edge,
    animated: isRunActive(detail.run.status) && travelled > 0,
    ...(handle === "false" ? { className: "edge-false" } : {}),
    label: handle === "main" ? String(travelled) : `${travelled} ${handle}`,
    labelBgPadding: [7, 4],
    labelBgStyle: { stroke: colours.border },
    labelStyle: { fill: colours.ink },
    ...(colours.stroke
      ? { style: { stroke: colours.stroke, strokeWidth: 2 } }
      : {}),
  };
};

/**
 * The run's own version of the flow as a read-only canvas. Each edge is
 * labelled with the number of items that travelled along it.
 */
const useTraceCanvas = (detail: RunDetail | undefined) =>
  useMemo(() => {
    const parsed = flowDefinitionSchema.safeParse(detail?.version.definition);
    if (!(detail && parsed.success)) {
      return { definition: null, edges: [], nodes: [] };
    }
    const canvas = definitionToCanvas(parsed.data);
    return {
      definition: parsed.data,
      edges: canvas.edges.map((edge) => traceEdge(edge, detail)),
      nodes: canvas.nodes,
    };
  }, [detail]);

const SummaryTile = ({
  active,
  className,
  count,
  icon,
  label,
  onPick,
}: {
  active: boolean;
  className: string;
  count: number;
  icon: ReactNode;
  label: string;
  onPick: () => void;
}) => (
  <Button
    aria-pressed={active}
    className={cn(
      "rounded-menu h-auto justify-start gap-2.5 px-3 py-2.5 text-left [&_svg:not([class*='size-'])]:size-[17px]",
      className,
      active && "ring-ring/15 ring-3"
    )}
    onClick={onPick}
    variant="outline"
  >
    {icon}
    <span className="flex-1">
      <span className="block text-xl leading-[1.1] font-semibold tracking-[-0.01em]">
        {count.toLocaleString()}
      </span>
      <span className="block text-xs leading-[1.3] font-medium opacity-85">
        {label}
      </span>
    </span>
  </Button>
);

const TraceSkeleton = () => (
  <div className="flex flex-1 flex-col gap-3 p-5" role="status">
    <span className="sr-only">Loading run</span>
    <Shimmer className="w-48" />
    <Shimmer className="h-16 w-full" />
    <Shimmer className="h-40 w-full" />
  </div>
);

const TraceTitleBar = ({
  canRun,
  detail,
  flowId,
  onViewChange,
  runId,
  view,
}: {
  canRun: boolean;
  detail: RunDetail;
  flowId: string;
  onViewChange: (view: View) => void;
  runId: string;
  view: View;
}) => {
  const queryClient = useQueryClient();
  const [isCanceling, setIsCanceling] = useState(false);
  const [isResuming, setIsResuming] = useState(false);
  const { run } = detail;
  const active = isRunActive(run.status);
  const cancelRequested = Boolean(run.cancelRequestedAt);
  const setView = onViewChange;

  const resume = async () => {
    setIsResuming(true);
    try {
      await notifyAction(apiClient.flows.runs.resume({ runId }), {
        error: "Could not resume the run",
        loading: "Resuming run…",
        success: "Run queued to resume",
      });
      await queryClient.invalidateQueries({ queryKey: runQueryKey(runId) });
    } catch {
      // The action toast reports the error.
    } finally {
      setIsResuming(false);
    }
  };

  const cancel = async () => {
    setIsCanceling(true);
    try {
      await notifyAction(apiClient.flows.runs.cancel({ runId }), {
        error: "Could not cancel the run",
        loading: "Requesting cancellation…",
        success: "Cancellation requested",
      });
      await queryClient.invalidateQueries({ queryKey: runQueryKey(runId) });
    } catch {
      // The action toast reports the error.
    } finally {
      setIsCanceling(false);
    }
  };

  return (
    <ShellHeader
      actions={
        <>
          <SegmentedControl
            aria-label="View"
            onValueChange={setView}
            options={[
              { icon: <ListTree />, label: "Timeline", value: "timeline" },
              { icon: <Workflow />, label: "On canvas", value: "canvas" },
            ]}
            value={view}
          />
          <Link
            className={buttonVariants({ variant: "outline" })}
            href={`/flows/${flowId}`}
          >
            Open flow
          </Link>
          {canRun && detail.canResume ? (
            <Button disabled={isResuming} onClick={resume} type="button">
              {isResuming ? "Resuming…" : "Resume run"}
            </Button>
          ) : null}
          {canRun && active ? (
            <Button
              disabled={isCanceling || cancelRequested}
              onClick={cancel}
              type="button"
              variant="destructive"
            >
              {cancelRequested ? "Canceling…" : "Cancel run"}
            </Button>
          ) : null}
        </>
      }
      context={
        <ContextChip
          label="Store"
          risk={detail.store.environment === "PROD" ? "production" : undefined}
        >
          {detail.store.name}
          <EnvTag environment={detail.store.environment} />
        </ContextChip>
      }
      crumbs={[
        { label: "Automation" },
        { href: `/flows/${flowId}`, label: detail.flowName },
        { href: `/flows/${flowId}/runs`, label: "Runs" },
        {
          label: (
            <h1 className="text-foreground truncate text-sm font-[550]">
              Run #{run.number}
            </h1>
          ),
        },
      ]}
      lead={
        <span data-testid="run-status">
          <StatusBadge status={run.status} />
        </span>
      }
      linkComponent={Link}
      productionNote="Production store. This run reads and writes live data."
      risk={detail.store.environment === "PROD" ? "production" : undefined}
    />
  );
};

const MetaItem = ({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) => (
  <div className="flex flex-col gap-0.5">
    <dt className="text-faint text-xs leading-4 font-medium tracking-[0.06em] uppercase">
      {label}
    </dt>
    <dd className="text-foreground flex items-center gap-1.5 text-sm leading-5 tabular-nums">
      {children}
    </dd>
  </div>
);

/** The run's facts as a strip of labelled values. */
const TraceMeta = ({ detail }: { detail: RunDetail }) => {
  const { run } = detail;
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-3">
      <MetaItem label="Flow">
        {detail.flowName} · v{detail.version.version}
      </MetaItem>
      <MetaItem label="Store">
        {detail.store.name}
        <EnvTag compact environment={detail.store.environment} />
      </MetaItem>
      <MetaItem label="Started by">
        {detail.startedByName ?? "Automatic"}
      </MetaItem>
      <MetaItem label="Started">
        {formatWhen(run.startedAt ?? run.createdAt)}
      </MetaItem>
      <MetaItem label="Duration">
        {run.startedAt ? formatDuration(run.startedAt, run.completedAt) : "—"}
      </MetaItem>
    </dl>
  );
};

const SummaryTiles = ({
  filter,
  onPick,
  selectedStep,
  totals,
}: {
  filter: ItemFilter;
  onPick: (filter: ItemFilter) => void;
  selectedStep: string | null;
  totals: Record<string, number>;
}) => {
  const pickFilter = onPick;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
      <SummaryTile
        active={filter === "ALL" && !selectedStep}
        className="border-border bg-card text-foreground"
        count={sumOf(totals)}
        icon={<Layers />}
        label="items processed"
        onPick={() => pickFilter("ALL")}
      />
      <SummaryTile
        active={filter === "SUCCEEDED"}
        className="border-[#cfe7d7] bg-[#f3faf5] text-(--status-success-fg) hover:bg-[#eaf6ee]"
        count={totals.SUCCEEDED ?? 0}
        icon={<CircleCheck />}
        label="succeeded"
        onPick={() => pickFilter("SUCCEEDED")}
      />
      <SummaryTile
        active={filter === "FAILED"}
        className="border-(--alert-danger-border) bg-[#fdf5f4] text-(--status-danger-fg) hover:bg-(--alert-danger-bg)"
        count={totals.FAILED ?? 0}
        icon={<CircleX />}
        label="failed · see errors"
        onPick={() => pickFilter("FAILED")}
      />
      <SummaryTile
        active={filter === "UNKNOWN"}
        className="border-(--status-unknown-bg) bg-(--status-unknown-bg) text-white hover:bg-(--status-unknown-bg)/90 hover:text-white"
        count={totals.UNKNOWN ?? 0}
        icon={<CircleHelp />}
        label="unknown · check in Shopify"
        onPick={() => pickFilter("UNKNOWN")}
      />
    </div>
  );
};

const TraceCanvas = ({
  canvas,
  onSelectStep,
  selectedStep,
}: {
  canvas: ReturnType<typeof useTraceCanvas>;
  onSelectStep: Dispatch<SetStateAction<string | null>>;
  selectedStep: string | null;
}) => {
  const setSelectedStep = onSelectStep;
  return (
    <div className="flow-canvas h-full min-h-[480px]">
      <ReactFlow
        deleteKeyCode={null}
        edges={canvas.edges}
        edgesFocusable={false}
        elementsSelectable
        fitView
        fitViewOptions={FIT_VIEW_OPTIONS}
        minZoom={0.15}
        nodes={canvas.nodes.map((node) => ({
          ...node,
          selected: node.id === selectedStep,
        }))}
        nodesConnectable={false}
        nodesDraggable={false}
        nodesFocusable
        nodeTypes={CANVAS_NODE_TYPES}
        onNodeClick={(_event, node) =>
          setSelectedStep((current) => (current === node.id ? null : node.id))
        }
        onPaneClick={() => setSelectedStep(null)}
      >
        <Background
          color="var(--input)"
          gap={18}
          size={1.2}
          variant={BackgroundVariant.Dots}
        />
        <Controls position="bottom-left" showInteractive={false} />
      </ReactFlow>
    </div>
  );
};

function Trace({ canRun, flowId, runId }: RunTraceProps) {
  const query = useRunPolling(runId);
  const searchParams = useSearchParams();
  const initialFilter = searchParams.get("status") as ItemFilter | null;
  const [view, setView] = useState<View>("timeline");
  const [selectedStep, setSelectedStep] = useState<string | null>(null);
  const [filter, setFilter] = useState<ItemFilter>(
    initialFilter && ITEM_FILTERS.has(initialFilter) ? initialFilter : "ALL"
  );
  const detail = query.data;
  const canvas = useTraceCanvas(detail);

  const overlays = useMemo(() => {
    const map = new Map<string, NodeRunOverlay>();
    for (const node of canvas.nodes) {
      const summary = detail?.nodes[node.id];
      map.set(node.id, {
        counts: summary?.counts ?? {},
        status: summary?.step?.status ?? null,
      });
    }
    return map;
  }, [canvas.nodes, detail]);

  if (query.isPending) {
    return <TraceSkeleton />;
  }
  if (query.isError || !detail || !canvas.definition) {
    return (
      <div className="p-8">
        <ErrorAlert
          message={getApiErrorMessage(
            query.error,
            "The run could not be read."
          )}
          onRetry={() =>
            notifyAction(query.refetch({ throwOnError: true }), {
              error: "Could not load run",
              loading: "Refreshing run…",
              success: "Run refreshed",
            })
          }
          title="Couldn't load the run."
        />
      </div>
    );
  }

  const { run } = detail;
  const active = isRunActive(run.status);
  const steps = orderSteps(canvas.definition);
  const stepNames = new Map(
    steps.map((node) => [node.id, node.name || node.type])
  );
  const totals = totalCounts(detail.nodes);
  const scopedCounts = selectedStep
    ? (detail.nodes[selectedStep]?.counts ?? {})
    : totals;
  const stopped = errorText(run.error);

  const pickFilter = (next: ItemFilter) => {
    setFilter(next);
    setSelectedStep(null);
  };

  return (
    <RunOverlayContext.Provider value={overlays}>
      <div className="flex min-h-[640px] flex-1 flex-col">
        <div className="border-border flex flex-col gap-3 border-b px-5 pt-4 pb-3.5">
          <TraceTitleBar
            canRun={canRun}
            detail={detail}
            flowId={flowId}
            onViewChange={setView}
            runId={runId}
            view={view}
          />
          <TraceMeta detail={detail} />
          {detail.fetchProgress.map((progress) => (
            <p className="text-muted-foreground text-sm" key={progress.nodeId}>
              {progress.pages.toLocaleString()} batches saved ·{" "}
              {progress.customers.toLocaleString()} customers saved
              {progress.done ? " · Fetch complete" : " · Resumable checkpoint"}
            </p>
          ))}
          {detail.files.length > 0 ? (
            <div className="flex flex-wrap gap-3">
              {detail.files.map((file) => (
                <a
                  className="text-accent-ink text-sm underline"
                  href={`/api/flow-runs/${encodeURIComponent(runId)}/files/${encodeURIComponent(file.id)}/download`}
                  key={file.id}
                >
                  Download {file.fileName} ({Math.ceil(file.sizeBytes / 1024)}{" "}
                  KB)
                </a>
              ))}
            </div>
          ) : null}
          <SummaryTiles
            filter={filter}
            onPick={pickFilter}
            selectedStep={selectedStep}
            totals={totals}
          />
          {stopped ? (
            <ErrorAlert message={stopped} title="The run stopped." />
          ) : null}
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(340px,38%)]">
          <div className="border-border min-h-0 min-w-0 overflow-auto border-r">
            {view === "timeline" ? (
              <RunTimeline
                nodes={detail.nodes}
                onSelectStep={setSelectedStep}
                selectedStep={selectedStep}
                steps={steps}
              />
            ) : (
              <TraceCanvas
                canvas={canvas}
                onSelectStep={setSelectedStep}
                selectedStep={selectedStep}
              />
            )}
          </div>
          <RunItemsPanel
            counts={scopedCounts}
            filter={filter}
            isRunActive={active}
            onFilterChange={setFilter}
            runId={runId}
            selectedStep={selectedStep}
            shopDomain={detail.store.shopDomain}
            stepNames={stepNames}
          />
        </div>
      </div>
    </RunOverlayContext.Provider>
  );
}

export function RunTrace(props: RunTraceProps) {
  return (
    <ReactFlowProvider>
      <Trace {...props} />
    </ReactFlowProvider>
  );
}
