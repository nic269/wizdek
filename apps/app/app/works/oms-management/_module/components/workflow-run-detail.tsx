"use client";

import {
  Button,
  ChevronDown,
  CopyAction,
  cn,
  Download,
  FileText,
  LoaderCircle,
  RefreshCw,
  SegmentedControl,
  toast,
} from "@repo/design-system";
import { Skeleton } from "@repo/design-system/components/ui/skeleton";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { Actor, PublicProfile, TargetRef } from "../lib/contracts";
import { queryKey } from "../lib/contracts";
import { workflowInterval } from "../lib/polling";
import { request } from "./management-app";
import { ErrorNotice, RunStatusPill, refreshView } from "./oms-ui";
import { useWorkflowActions } from "./workflow-actions";
import {
  formatDuration,
  formatLogDate,
  formatLogLabel,
  type WorkflowDetail,
  type WorkflowLog,
  type WorkflowRun,
} from "./workflow-types";

const json = (value: unknown) => JSON.stringify(value ?? {}, null, 2);
export function WorkflowRunDetailPanel({
  profile,
  actor,
  runId,
  autoRefresh,
  timeZone,
}: {
  profile: PublicProfile;
  actor: Actor;
  runId: string | null;
  autoRefresh: boolean;
  timeZone?: string | undefined;
}) {
  const target = { profileId: profile.id, revision: profile.revision };
  const { action, error, perform } = useWorkflowActions(target, runId);
  const query = useInfiniteQuery({
    enabled: Boolean(runId),
    getNextPageParam: (last: WorkflowDetail) => last.nextSequence ?? undefined,
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({
        after: String(pageParam),
        id: runId ?? "",
        profileId: profile.id,
        resource: "log",
        revision: String(profile.revision),
      });
      const result = await request<{ target: TargetRef; data: WorkflowDetail }>(
        `diagnostics?${params}`,
        { signal }
      );
      if (
        result.target.profileId !== profile.id ||
        result.target.revision !== profile.revision
      ) {
        throw new Error("The connection changed. Refresh this view.");
      }
      return result.data;
    },
    queryKey: queryKey(actor.id, target, "configured", "log", { id: runId }),
    refetchInterval: (current) =>
      workflowInterval(
        autoRefresh,
        current.state.data?.pages.map((page) => page.run)
      ),
  });
  const [level, setLevel] = useState<"ALL" | "ERROR" | "WARN">("ALL");
  const [contextOpen, setContextOpen] = useState(false);
  const run = query.data?.pages[0]?.run;
  const logs = query.data?.pages.flatMap((page) => page.logs) ?? [];
  if (!runId) {
    return (
      <div className={cn(PANE, "place-items-center p-6 text-center")}>
        <div className="flex flex-col items-center gap-2">
          <span className="border-wz-border bg-wz-raised text-wz-fg-2 grid size-10 place-items-center rounded-[10px] border">
            <FileText aria-hidden="true" className="size-[18px]" />
          </span>
          <h2 className="m-0 mt-1 text-[14px] font-semibold">
            Select a workflow run
          </h2>
          <p className="text-wz-fg-4 m-0 max-w-[300px] text-[13px]">
            Its context, timeline and payloads show here.
          </p>
        </div>
      </div>
    );
  }
  if (query.isPending) {
    return (
      <div className={cn(PANE, "content-start gap-3 p-5")} role="status">
        <span className="sr-only">Loading workflow details…</span>
        <Skeleton className="h-20 w-full rounded-[10px]" />
        <Skeleton className="h-72 w-full rounded-[10px]" />
      </div>
    );
  }
  if (query.error && !run) {
    return (
      <div className={cn(PANE, "content-start justify-items-start gap-3 p-5")}>
        <ErrorNotice message={query.error.message} />
        <Button
          className="h-8"
          onClick={() =>
            refreshView(
              query.refetch({ throwOnError: true }),
              "workflow details"
            )
          }
          type="button"
          variant="secondary"
        >
          Retry details
        </Button>
      </div>
    );
  }
  if (!run) {
    return null;
  }
  const visibleLogs =
    level === "ALL" ? logs : logs.filter((log) => log.level === level);
  const failure = error || query.error?.message;
  const countOf = (name: string) =>
    logs.filter((log) => log.level === name).length;
  return (
    <section aria-label="Workflow detail" className="flex min-w-0 flex-col">
      <RunHeader
        action={action}
        fetching={query.isFetching}
        onCopy={() => perform("copy")}
        onDownload={() => perform("download")}
        onRefresh={() =>
          refreshView(query.refetch({ throwOnError: true }), "workflow details")
        }
        run={run}
      />
      <div className="flex min-w-0 flex-col gap-[18px] px-5 pt-[18px] pb-[22px]">
        <RunMetrics logs={logs} run={run} timeZone={timeZone} />
        {failure ? <ErrorNotice message={failure} /> : null}
        <FailureNote
          level={level}
          logs={logs}
          onToggle={() => setLevel(level === "ERROR" ? "ALL" : "ERROR")}
          run={run}
        />
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center gap-2">
            <h3 className={cn(LABEL, "flex-1")}>Run context</h3>
            <button
              aria-expanded={contextOpen}
              className={LINK}
              onClick={() => setContextOpen((open) => !open)}
              type="button"
            >
              {contextOpen ? "Collapse" : "Expand"}
            </button>
          </div>
          <pre
            className={cn(
              "border-wz-line-2 bg-wz-inset text-wz-fg-2 m-0 overflow-auto rounded-[10px] border px-3.5 py-3 font-mono text-[12px] leading-[1.65]",
              contextOpen ? "max-h-[560px]" : "max-h-[160px]"
            )}
          >
            {json(run.summary)}
          </pre>
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex min-h-8 flex-wrap items-center gap-2">
            <h3 className={cn(LABEL, "flex-1")}>
              Logs{" "}
              <span className="tracking-normal normal-case">
                · {logs.length} loaded
              </span>
            </h3>
            <SegmentedControl
              aria-label="Log level"
              onValueChange={setLevel}
              options={[
                { count: logs.length, label: "All", value: "ALL" },
                { count: countOf("ERROR"), label: "Errors", value: "ERROR" },
                { count: countOf("WARN"), label: "Warn", value: "WARN" },
              ]}
              value={level}
            />
          </div>
          <div className="border-wz-line-2 bg-wz-inset max-h-[760px] overflow-y-auto rounded-[10px] border py-1">
            {visibleLogs.map((log) => (
              <TimelineLog
                key={log.id ?? log.sequence}
                log={log}
                timeZone={timeZone}
              />
            ))}
            {visibleLogs.length ? null : (
              <p className="text-wz-fg-4 m-0 py-8 text-center text-[13px]">
                {level === "ALL"
                  ? "No log entries recorded."
                  : "No entries at this level."}
              </p>
            )}
          </div>
          {query.hasNextPage ? (
            <div>
              <Button
                aria-busy={query.isFetchingNextPage}
                className="h-[30px] min-w-[176px] px-3"
                disabled={query.isFetchingNextPage}
                onClick={() =>
                  query
                    .fetchNextPage({ throwOnError: true })
                    .catch(() => toast.error("Couldn't load more log entries"))
                }
                type="button"
                variant="secondary"
              >
                {query.isFetchingNextPage ? (
                  <>
                    <LoaderCircle aria-hidden="true" className="animate-spin" />
                    Loading…
                  </>
                ) : (
                  "Load more log entries"
                )}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

const PANE = "grid min-h-[420px] min-w-0";

function RunHeader({
  action,
  fetching,
  onCopy,
  onDownload,
  onRefresh,
  run,
}: {
  action: string | null;
  fetching: boolean;
  onCopy: () => Promise<void>;
  onDownload: () => void;
  onRefresh: () => void;
  run: WorkflowRun;
}) {
  return (
    <header className="border-wz-line-2 flex items-start gap-3 border-b px-5 pt-4 pb-3.5 max-sm:flex-wrap max-sm:px-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1 max-sm:basis-full">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 text-[15px] font-semibold break-words">
            {run.title || run.id}
          </h2>
          <RunStatusPill status={run.status} />
        </div>
        <span className="text-wz-fg-4 font-mono text-[12px] break-all">
          run {run.id}
        </span>
      </div>
      <div className="flex flex-wrap justify-end gap-1.5 max-sm:justify-start">
        {run.module === "IMPORT_EXPORT" && run.targetType === "ImportBatch" ? (
          <Button
            aria-busy={action === "download"}
            className="h-[30px] min-w-[164px] px-3"
            disabled={action !== null}
            onClick={onDownload}
            type="button"
            variant="secondary"
          >
            {action === "download" ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <Download aria-hidden="true" />
            )}
            {action === "download" ? "Downloading…" : "Download original"}
          </Button>
        ) : null}
        <CopyAction
          disabled={action === "download"}
          idleLabel="Copy bundle"
          label="Copy bundle"
          onCopy={onCopy}
        />
        <Button
          aria-label="Refresh workflow details"
          className="wz-tip wz-tip-end size-[30px]"
          disabled={fetching}
          onClick={onRefresh}
          size="icon"
          type="button"
          variant="ghost"
        >
          <RefreshCw
            aria-hidden="true"
            className={fetching ? "animate-spin" : ""}
          />
        </Button>
      </div>
    </header>
  );
}
const LABEL =
  "m-0 text-[11.5px] font-medium tracking-[0.06em] text-wz-fg-6 uppercase";
const LINK =
  "border-0 bg-transparent p-0 text-[12.5px] text-wz-accent-2 hover:text-wz-accent-3";

/** For a failed run, its last error and a switch to the error entries. */
function FailureNote({
  level,
  logs,
  onToggle,
  run,
}: {
  level: string;
  logs: WorkflowLog[];
  onToggle: () => void;
  run: WorkflowRun;
}) {
  const status = run.status.toUpperCase();
  const failed = status === "FAILED";
  if (!(failed || status === "COMPLETED_WITH_ERRORS")) {
    return null;
  }
  const last = logs.filter((log) => log.level === "ERROR").at(-1);
  const tone = failed ? "var(--wz-red)" : "var(--wz-amber)";
  return (
    <div
      className="flex items-start gap-2.5 rounded-[10px] border p-3 text-[13px]"
      role="alert"
      style={{
        background: `color-mix(in srgb, ${tone} 8%, transparent)`,
        borderColor: `color-mix(in srgb, ${tone} 30%, transparent)`,
      }}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">
          {failed ? "This run failed" : "This run completed with errors"}
        </span>
        <span className="text-wz-fg-2 break-words">
          {last?.errorMessage ||
            last?.message ||
            `${run.errorCount ?? 0} errors were logged.`}
        </span>
      </span>
      <button
        className={cn(LINK, "whitespace-nowrap")}
        onClick={onToggle}
        type="button"
      >
        {level === "ERROR" ? "Show all entries" : "Show errors"}
      </button>
    </div>
  );
}

const LEVEL_SURFACES: Record<string, string> = {
  ERROR: "bg-[color-mix(in_srgb,var(--wz-red)_7%,transparent)]",
  WARN: "bg-[color-mix(in_srgb,var(--wz-amber)_6%,transparent)]",
};
const LEVEL_TEXT: Record<string, string> = {
  ERROR: "text-wz-red-3 font-semibold",
  WARN: "text-wz-amber-2",
};

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string | null | undefined;
  tone?: string | undefined;
}) {
  return (
    <div className="bg-wz-panel flex min-w-0 flex-col gap-1 px-3 py-2.5">
      <dt className={LABEL}>{label}</dt>
      <dd className={cn("m-0 text-[13px] break-words tabular-nums", tone)}>
        {value || "—"}
      </dd>
    </div>
  );
}
function TimelineLog({
  log,
  timeZone,
}: {
  log: WorkflowLog;
  timeZone?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const hasDetails = Boolean(log.errorDetails || log.metadata);
  const meta = [
    log.stage,
    `#${log.sequence}`,
    log.event,
    log.status,
    log.rowNumber === null || log.rowNumber === undefined
      ? null
      : `Row ${log.rowNumber}`,
    log.shopDomain,
    log.operationName,
    log.durationMs === null || log.durationMs === undefined
      ? null
      : formatDuration(log.durationMs),
    log.errorName,
    log.errorCode,
  ].filter((item): item is string => Boolean(item));
  const uniqueMeta = [...new Set(meta)];
  return (
    <article
      className={cn(
        "border-wz-line-1 border-b px-3.5 pt-[5px] pb-1.5 last:border-b-0",
        LEVEL_SURFACES[log.level]
      )}
    >
      <div className="flex items-baseline gap-3 font-mono text-[12px] leading-[22px]">
        <time
          className="text-wz-fg-6 w-[88px] flex-none whitespace-nowrap tabular-nums"
          dateTime={log.createdAt}
          title={formatLogDate(log.createdAt, false, timeZone)}
        >
          {formatLogDate(log.createdAt, true, timeZone)}
        </time>
        <span
          className={cn(
            "w-[42px] flex-none",
            LEVEL_TEXT[log.level] ?? "text-wz-fg-4"
          )}
        >
          {log.level}
        </span>
        <span className="text-wz-fg min-w-0 flex-1 break-words whitespace-pre-wrap">
          {log.message}
        </span>
      </div>
      <div
        className={cn(
          INDENT,
          "text-wz-fg-4 flex flex-wrap gap-x-2.5 text-[12px] leading-[18px]"
        )}
      >
        {uniqueMeta.map((item) => (
          <span
            className={
              item === log.stage ? "text-wz-fg-2 font-medium" : undefined
            }
            key={item}
          >
            {item}
          </span>
        ))}
      </div>
      {log.targetId ? (
        <p
          className={cn(
            INDENT,
            "text-wz-fg-4 m-0 font-mono text-[12px] leading-[18px] break-all"
          )}
        >
          {[log.targetType, log.targetId].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      {log.errorMessage && log.errorMessage !== log.message ? (
        <p
          className={cn(
            INDENT,
            "text-wz-red-4 m-0 mt-0.5 text-[12.5px] leading-[18px] break-words whitespace-pre-wrap"
          )}
        >
          {log.errorMessage}
        </p>
      ) : null}
      {hasDetails ? (
        <div className={cn(INDENT, "py-0.5")}>
          <button
            aria-expanded={open}
            className="text-wz-fg-2 hover:text-wz-fg inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[12px] font-medium"
            onClick={() => setOpen((value) => !value)}
            type="button"
          >
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-3 transition-transform",
                open ? "" : "-rotate-90"
              )}
            />
            Payload
          </button>
          {open ? (
            <pre className="wz-up border-wz-fill bg-wz-subtle text-wz-fg-2 mt-1.5 mb-1 max-h-72 overflow-auto rounded-[10px] border px-3 py-2.5 font-mono text-[12px] leading-[1.6]">
              {json({ errorDetails: log.errorDetails, metadata: log.metadata })}
            </pre>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

/** Lines up a log entry's details under its message. */
const INDENT = "pl-[154px]";

function RunMetrics({
  run,
  logs,
  timeZone,
}: {
  run: WorkflowRun;
  logs: WorkflowLog[];
  timeZone?: string | undefined;
}) {
  const warnings =
    run.warningCount ?? logs.filter((log) => log.level === "WARN").length;
  const errors =
    run.errorCount ?? logs.filter((log) => log.level === "ERROR").length;
  // Columns follow the details' own width: a drawer or phone shows two.
  return (
    <div className="@container">
      <dl className="border-wz-line-2 bg-wz-line-2 m-0 grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border @md:grid-cols-3 @xl:grid-cols-5">
        <Metric label="Feature" tone="font-mono" value={run.featureKey} />
        <Metric label="Workflow" tone="font-mono" value={run.workflowKey} />
        <Metric
          label="Target"
          tone="font-mono"
          value={[run.targetType, run.targetId].filter(Boolean).join(" · ")}
        />
        <Metric
          label="Actor"
          value={
            run.actor
              ? [run.actor.name, run.actor.email].filter(Boolean).join(" · ")
              : "system"
          }
        />
        <Metric label="Module" value={formatLogLabel(run.module)} />
        <Metric
          label="Started"
          value={formatLogDate(run.startedAt ?? run.createdAt, false, timeZone)}
        />
        <Metric
          label="Completed"
          value={
            run.status.toUpperCase() === "RUNNING"
              ? "Still running"
              : formatLogDate(run.completedAt, false, timeZone)
          }
        />
        <Metric label="Duration" value={formatDuration(run.durationMs)} />
        <Metric
          label="Warnings"
          tone={warnings > 0 ? "text-wz-amber-2" : undefined}
          value={String(warnings)}
        />
        <Metric
          label="Errors"
          tone={errors > 0 ? "text-wz-red-3" : undefined}
          value={String(errors)}
        />
      </dl>
    </div>
  );
}
