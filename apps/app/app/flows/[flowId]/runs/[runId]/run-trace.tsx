"use client";

import "@xyflow/react/dist/style.css";
import "../../flow-builder.css";
import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  ArrowLeft,
  Button,
  cn,
  Download,
  EnvPill,
  PAGE_COLUMN,
  PageFrame,
  PageTitle,
  RotateCcw,
  SegmentedControl,
  Shimmer,
  Square,
  StateCard,
  TriangleAlert,
  toast,
} from "@repo/design-system";
import { flowDefinitionSchema } from "@repo/flows/definition";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
} from "@xyflow/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useMemo, useState } from "react";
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
import { runStarter, runTone, runTriggerName } from "../run-labels";
import { RunsHeader } from "../runs-panel";
import { type ItemFilter, RunItemsPanel } from "./run-items-panel";
import { RunTimeline } from "./run-timeline";
import type { RunTraceProps } from "./run-trace-loader";
import { errorText, orderSteps, sumOf, totalCounts } from "./trace-model";
import {
  fetchRun,
  type RunDetail,
  runQueryKey,
  useRunPolling,
} from "./use-run-polling";

const CANVAS_NODE_TYPES = { [CANVAS_NODE_TYPE]: FlowNodeCard };
const FIT_VIEW_OPTIONS = { maxZoom: 1, padding: 0.12 };
const ITEM_FILTERS = new Set<ItemFilter>([
  "ALL",
  "UNKNOWN",
  "FAILED",
  "SUCCEEDED",
]);

type View = "timeline" | "canvas";
type FlowDefinitionValue = NonNullable<
  ReturnType<typeof flowDefinitionSchema.safeParse>["data"]
>;

/** An edge of the trace, labelled and coloured by the items that took it. */
const traceEdge = (edge: CanvasEdge, detail: RunDetail): CanvasEdge => {
  const handle = edge.sourceHandle ?? "main";
  const travelled = detail.nodes[edge.source]?.emitted[handle] ?? 0;
  return {
    ...edge,
    animated: isRunActive(detail.run.status) && travelled > 0,
    ...(handle === "false" ? { className: "edge-false" } : {}),
    label: handle === "main" ? String(travelled) : `${travelled} ${handle}`,
    ...(travelled > 0
      ? { style: { stroke: "var(--wz-green)", strokeWidth: 1.5 } }
      : {}),
  };
};

/** The run's own version of the flow as a read-only canvas. */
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

/** "Anh", or "Webhook · orders/create" when no person started the run. */
const startedBy = (detail: RunDetail, definition: FlowDefinitionValue) => {
  if (detail.startedByName) {
    return detail.startedByName;
  }
  const { triggerType } = detail.run;
  const trigger = definition.nodes.find(
    (node) => node.type === `trigger.${triggerType}`
  );
  const starter = runStarter({
    startedByName: null,
    triggerConfig: (trigger?.config as Record<string, unknown>) ?? null,
    triggerType,
  });
  const name = runTriggerName(triggerType);
  return starter === name ? name : `${name} · ${starter}`;
};

const TraceSkeleton = () => (
  <div className={cn(PAGE_COLUMN, "gap-3")} role="status">
    <span className="sr-only">Loading run</span>
    <Shimmer className="w-48" />
    <Shimmer className="h-16 w-full max-w-[840px]" />
    <Shimmer className="h-40 w-full max-w-[840px]" />
  </div>
);

/** Run actions: stop a run in progress (after a confirm) or resume one. */
const RunActions = ({
  canRun,
  detail,
  runId,
}: {
  canRun: boolean;
  detail: RunDetail;
  runId: string;
}) => {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { run } = detail;
  if (!canRun) {
    return null;
  }
  const act = async (
    call: () => Promise<unknown>,
    failure: string
  ): Promise<void> => {
    setBusy(true);
    try {
      await call();
      await queryClient.invalidateQueries({ queryKey: runQueryKey(runId) });
    } catch (error) {
      toast.error(failure, {
        description: getApiErrorMessage(error, "Try again in a moment."),
      });
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  if (detail.canResume) {
    return (
      <Button
        disabled={busy}
        onClick={() =>
          act(
            () => apiClient.flows.runs.resume({ runId }),
            "Could not resume the run"
          )
        }
        variant="secondary"
      >
        <RotateCcw />
        {busy ? "Resuming…" : "Resume run"}
      </Button>
    );
  }
  if (!isRunActive(run.status)) {
    return null;
  }
  if (run.cancelRequestedAt) {
    return (
      <Button disabled variant="secondary">
        Stopping…
      </Button>
    );
  }
  if (asking) {
    return (
      <>
        <Button onClick={() => setAsking(false)} variant="ghost">
          Keep running
        </Button>
        <Button
          disabled={busy}
          onClick={() =>
            act(
              () => apiClient.flows.runs.cancel({ runId }),
              "Could not stop the run"
            )
          }
          variant="danger"
        >
          Stop run
        </Button>
      </>
    );
  }
  return (
    <Button onClick={() => setAsking(true)} variant="secondary">
      <Square />
      Stop run
    </Button>
  );
};

const MetaItem = ({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) => (
  <div className="flex min-w-0 flex-col gap-0.5">
    <dt className="text-wz-fg-4 text-xs">{label}</dt>
    <dd className="m-0 flex min-w-0 items-center gap-1.5 text-[13px]">
      {children}
    </dd>
  </div>
);

const TraceMeta = ({
  definition,
  detail,
}: {
  definition: FlowDefinitionValue;
  detail: RunDetail;
}) => {
  const { run } = detail;
  let duration = "—";
  if (run.startedAt) {
    duration = isRunActive(run.status)
      ? `Running for ${formatDuration(run.startedAt)}`
      : formatDuration(run.startedAt, run.completedAt);
  }
  return (
    <dl className="m-0 grid grid-cols-4 gap-3 max-sm:grid-cols-2">
      <MetaItem label="Store">
        <span className="truncate">{detail.store.name}</span>
        <EnvPill environment={detail.store.environment} short />
      </MetaItem>
      <MetaItem label="Started by">
        <span className="truncate">{startedBy(detail, definition)}</span>
      </MetaItem>
      <MetaItem label="Started">
        {formatWhen(run.startedAt ?? run.createdAt)}
      </MetaItem>
      <MetaItem label="Duration">
        <span className="tabular-nums">{duration}</span>
      </MetaItem>
    </dl>
  );
};

const SummaryBar = ({
  onSeeErrors,
  totals,
}: {
  onSeeErrors: () => void;
  totals: Record<string, number>;
}) => {
  const failed = totals.FAILED ?? 0;
  const count = (value: number) => value.toLocaleString("en-US");
  return (
    <div className="bg-wz-panel border-wz-line-2 flex flex-wrap items-center gap-3.5 rounded-[12px] border px-3.5 py-3 text-[13px] tabular-nums">
      <span>
        <strong className="font-semibold">{count(sumOf(totals))}</strong>{" "}
        <span className="text-wz-fg-4">items processed</span>
      </span>
      <span className="text-wz-green-2">
        {count(totals.SUCCEEDED ?? 0)} succeeded
      </span>
      <span className={failed > 0 ? "text-wz-red-3" : "text-wz-fg-4"}>
        {count(failed)} failed
      </span>
      <span className="text-wz-fg-4">{count(totals.UNKNOWN ?? 0)} unknown</span>
      <span className="flex-1" />
      {failed > 0 ? (
        <Button
          className="h-auto p-0 text-[13px]"
          onClick={onSeeErrors}
          variant="link"
        >
          See errors
        </Button>
      ) : null}
    </div>
  );
};

/** Why the run ended early, when it did. */
const StopNote = ({ detail }: { detail: RunDetail }) => {
  const { run } = detail;
  if (run.status === "CANCELED") {
    return (
      <p className="bg-wz-subtle border-wz-line-2 text-wz-fg-3 m-0 rounded-[10px] border px-3 py-2.5 text-[13px]">
        The run stopped. Items already processed keep their changes; the rest
        were not started.
      </p>
    );
  }
  const message = errorText(run.error);
  if (!message) {
    return null;
  }
  return (
    <p
      className="text-wz-red-3 m-0 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-red)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-red)_8%,transparent)] px-3 py-2.5 text-[13px]"
      role="alert"
    >
      The run stopped. {message}
    </p>
  );
};

/** Files a run wrote, and how far a long Shopify read has got. */
const RunOutputs = ({
  detail,
  runId,
}: {
  detail: RunDetail;
  runId: string;
}) => {
  if (detail.files.length === 0 && detail.fetchProgress.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5 text-[13px]">
      {detail.fetchProgress.map((progress) => (
        <span className="text-wz-fg-3 tabular-nums" key={progress.nodeId}>
          {progress.pages.toLocaleString("en-US")} batches saved ·{" "}
          {progress.customers.toLocaleString("en-US")} customers saved ·{" "}
          {progress.done ? "Fetch complete" : "Resumable checkpoint"}
        </span>
      ))}
      {detail.files.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {detail.files.map((file) => (
            <Button
              className="max-w-full"
              key={file.id}
              nativeButton={false}
              render={
                <a
                  href={`/api/flow-runs/${encodeURIComponent(runId)}/files/${encodeURIComponent(file.id)}/download`}
                />
              }
              size="sm"
              variant="secondary"
            >
              <Download />
              <span className="truncate">Download {file.fileName}</span>
              <span className="flex-none">
                ({Math.ceil(file.sizeBytes / 1024)} KB)
              </span>
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
};

const TraceCanvas = ({
  canvas,
  onSelectStep,
  selectedStep,
}: {
  canvas: ReturnType<typeof useTraceCanvas>;
  onSelectStep: (nodeId: string | null) => void;
  selectedStep: string | null;
}) => (
  <div className="flow-canvas h-[560px]">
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
        onSelectStep(node.id === selectedStep ? null : node.id)
      }
      onPaneClick={() => onSelectStep(null)}
    >
      <Background
        color="var(--wz-active)"
        gap={20}
        size={2}
        variant={BackgroundVariant.Dots}
      />
    </ReactFlow>
  </div>
);

const TraceError = ({
  error,
  flowId,
  onRetry,
}: {
  error: unknown;
  flowId: string;
  onRetry: () => void;
}) => (
  <div className={PAGE_COLUMN}>
    <StateCard
      actions={
        <>
          <Button onClick={onRetry} variant="secondary">
            Try again
          </Button>
          <Button
            nativeButton={false}
            render={<Link href={`/flows/${flowId}/runs`} />}
            variant="ghost"
          >
            All runs
          </Button>
        </>
      }
      icon={<TriangleAlert />}
      title="Couldn't load the run"
    >
      {getApiErrorMessage(
        error,
        "The run keeps going while this page retries."
      )}
    </StateCard>
  </div>
);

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
      <TraceError
        error={query.error}
        flowId={flowId}
        onRetry={() => query.refetch()}
      />
    );
  }

  const { run } = detail;
  const tone = runTone(run.status);
  const steps = orderSteps(canvas.definition);
  const stepNames = new Map(
    steps.map((node) => [node.id, node.name || node.type])
  );
  const totals = totalCounts(detail.nodes);
  const scopedCounts = selectedStep
    ? (detail.nodes[selectedStep]?.counts ?? {})
    : totals;

  return (
    <RunOverlayContext.Provider value={overlays}>
      {/* Below 1024 the items stack under the run and the page scrolls as
          one; the run column then sizes to its content. */}
      <div className="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto max-lg:[&>*:first-child]:flex-none max-lg:[&>*:first-child]:overflow-visible">
        <PageFrame>
          {/* Phones go back to the runs from the header. */}
          <Button
            className="h-auto self-start p-0 text-[13px] max-sm:hidden"
            nativeButton={false}
            render={<Link href={`/flows/${flowId}/runs`} />}
            variant="link"
          >
            <ArrowLeft />
            All runs
          </Button>
          <PageTitle
            actions={
              <RunActions canRun={canRun} detail={detail} runId={runId} />
            }
            adornment={
              <span
                className={cn(
                  "inline-flex h-5 items-center gap-[5px] rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap",
                  tone.chip
                )}
                data-testid="run-status"
              >
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    tone.dot,
                    tone.pulse && "wz-pulse"
                  )}
                />
                {tone.short}
              </span>
            }
            // The phone header already reads "Run #n", so the heading stays
            // for screen readers only and the status chip leads the row.
            className="items-center max-sm:items-center max-sm:[&_h1]:sr-only"
            title={`Run #${run.number}`}
          />
          <TraceMeta definition={canvas.definition} detail={detail} />
          <SummaryBar
            onSeeErrors={() => {
              setFilter("FAILED");
              setSelectedStep(null);
            }}
            totals={totals}
          />
          <StopNote detail={detail} />
          <RunOutputs detail={detail} runId={runId} />
          <section
            aria-label="Steps"
            className="bg-wz-panel border-wz-line-2 overflow-hidden rounded-[12px] border"
          >
            <div className="flex flex-wrap items-center gap-2.5 py-2.5 pr-3 pl-4">
              <h2 className="m-0 flex-1 text-[15px] font-semibold">Steps</h2>
              <SegmentedControl
                aria-label="View"
                onValueChange={setView}
                options={[
                  { label: "Timeline", value: "timeline" },
                  { label: "On canvas", value: "canvas" },
                ]}
                value={view}
              />
            </div>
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
          </section>
        </PageFrame>
        <RunItemsPanel
          counts={scopedCounts}
          filter={filter}
          isRunActive={isRunActive(run.status)}
          key={`${selectedStep ?? ""}:${filter}`}
          onClearStep={() => setSelectedStep(null)}
          onFilterChange={setFilter}
          runId={runId}
          selectedStep={selectedStep}
          shopDomain={detail.store.shopDomain}
          stepNames={stepNames}
        />
      </div>
    </RunOverlayContext.Provider>
  );
}

/**
 * The header, titled with the run's number once the trace has loaded it. It
 * only reads the trace's query; the trace does the polling.
 */
const TraceHeader = ({ flowId, flowName, runId }: RunTraceProps) => {
  const number = useQuery({
    enabled: false,
    queryFn: () => fetchRun(runId),
    queryKey: runQueryKey(runId),
  }).data?.run.number;
  return (
    <RunsHeader
      flowId={flowId}
      flowName={flowName}
      run={number === undefined ? "Run" : `Run #${number}`}
    />
  );
};

export function RunTrace(props: RunTraceProps) {
  return (
    <ReactFlowProvider>
      <TraceHeader {...props} />
      <Trace {...props} />
    </ReactFlowProvider>
  );
}
