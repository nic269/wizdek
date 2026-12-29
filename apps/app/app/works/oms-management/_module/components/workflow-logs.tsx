"use client";

import {
  Button,
  ChevronLeft,
  cn,
  TABLET_WIDE,
  useMinWidth,
  usePhone,
} from "@repo/design-system";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { Skeleton } from "@repo/design-system/components/ui/skeleton";
import { Switch } from "@repo/design-system/components/ui/switch";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useEffect, useState } from "react";
import type { Actor, PublicProfile, TargetRef } from "../lib/contracts";
import { queryKey } from "../lib/contracts";
import { workflowInterval } from "../lib/polling";
import { LogFilters, type LogFilterValues } from "./log-filters";
import { request } from "./management-app";
import { ErrorNotice, RunStatusPill, refreshView } from "./oms-ui";
import { WorkflowRunDetailPanel } from "./workflow-run-detail";
import {
  formatDuration,
  formatLogDate,
  type WorkflowRun,
} from "./workflow-types";

const FILTER_KEYS = [
  "search",
  "module",
  "status",
  "featureKey",
  "shopDomain",
  "actorId",
  "from",
  "to",
] as const;
type Cursor = Record<string, string>;
type LogsLayout = "phone" | "tablet" | "wide";

const layoutOf = (phone: boolean, wide: boolean): LogsLayout => {
  if (phone) {
    return "phone";
  }
  return wide ? "wide" : "tablet";
};

/**
 * Where a run's details go: beside the list when wide, in a drawer over the
 * full-width list on tablets, in place of the list on phones. Only wide
 * screens open the first run before one is chosen.
 */
const splitFor = (
  layout: LogsLayout,
  selected: string | null,
  runId: string | null
) => ({
  activeId: layout === "wide" ? runId : selected,
  drawer: layout === "tablet" && selected !== null,
  hideList: layout === "phone" && selected !== null,
  inline: layout === "wide" || (layout === "phone" && selected !== null),
});

/** A run's details in a drawer, over the list (tablets). */
const RunDrawer = ({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) => (
  <Sheet
    onOpenChange={(open) => {
      if (!open) {
        onClose();
      }
    }}
    open
  >
    <SheetContent side="right">
      <SheetHeader className="border-wz-line-2 border-b px-5 pt-[18px] pb-4">
        <SheetTitle>Run details</SheetTitle>
      </SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </SheetContent>
  </Sheet>
);

/** The run's details, under an "All runs" link back to the list on phones. */
const RunDetailColumn = ({
  children,
  onBack,
  showBack,
}: {
  children: ReactNode;
  onBack: () => void;
  showBack: boolean;
}) => (
  <div className="flex min-w-0 flex-col">
    {showBack ? (
      <Button
        className="border-wz-line-2 h-11 justify-start rounded-none border-b px-3"
        onClick={onBack}
        type="button"
        variant="ghost"
      >
        <ChevronLeft aria-hidden="true" />
        All runs
      </Button>
    ) : null}
    {children}
  </div>
);

export function WorkflowLogs({
  profile,
  actor,
}: {
  profile: PublicProfile;
  actor: Actor;
}) {
  const [filters, setFilters] = useState<LogFilterValues>({});
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [cursors, setCursors] = useState<Cursor[]>([{}]);
  const [page, setPage] = useState(0);
  const [autoRefresh, setAutoRefresh] = useState(false);
  // Phones show the list, then one run in its place with a way back.
  const phone = usePhone();
  const layout = layoutOf(phone, useMinWidth(TABLET_WIDE));
  const target = { profileId: profile.id, revision: profile.revision };
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setFilters(
      Object.fromEntries(
        FILTER_KEYS.flatMap((key) =>
          params.get(key) ? [[key, params.get(key) as string]] : []
        )
      )
    );
    setSelected(params.get("run"));
    setReady(true);
  }, []);
  const updateUrl = (nextFilters: LogFilterValues, run: string | null) => {
    const url = new URL(window.location.href);
    for (const key of FILTER_KEYS) {
      const value = nextFilters[key];
      if (value) {
        url.searchParams.set(key, value);
      } else {
        url.searchParams.delete(key);
      }
    }
    if (run) {
      url.searchParams.set("run", run);
    } else {
      url.searchParams.delete("run");
    }
    window.history.replaceState(window.history.state, "", url);
  };
  const list = useQuery({
    enabled: ready,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        profileId: profile.id,
        resource: "logs",
        revision: String(profile.revision),
        ...filters,
        ...cursors[page],
      });
      const result = await request<{
        target: TargetRef;
        data: { rows: WorkflowRun[]; next: Cursor | null };
      }>(`diagnostics?${params}`, { signal });
      if (
        result.target.profileId !== profile.id ||
        result.target.revision !== profile.revision
      ) {
        throw new Error("The connection changed. Refresh this view.");
      }
      return result.data;
    },
    queryKey: queryKey(actor.id, target, "configured", "logs", {
      ...filters,
      ...cursors[page],
    }),
    refetchInterval: (query) =>
      workflowInterval(autoRefresh, query.state.data?.rows),
  });
  const options = useQuery({
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({
        profileId: profile.id,
        resource: "log-options",
        revision: String(profile.revision),
      });
      const result = await request<{
        target: TargetRef;
        data: { modules: string[]; featureKeys: string[]; timeZone?: string };
      }>(`diagnostics?${params}`, { signal });
      if (
        result.target.profileId !== profile.id ||
        result.target.revision !== profile.revision
      ) {
        throw new Error("The connection changed. Refresh this view.");
      }
      return result.data;
    },
    staleTime: 60_000,
    queryKey: queryKey(actor.id, target, "configured", "log-options"),
  });
  const runs = list.data?.rows ?? [];
  let footerLabel = "";
  if (list.isFetching) {
    footerLabel = "Updating…";
  } else if (list.dataUpdatedAt) {
    footerLabel = `Updated ${formatLogDate(list.dataUpdatedAt, true)}`;
  }
  const runId = selected ?? runs[0]?.id ?? null;
  const { activeId, drawer, hideList, inline } = splitFor(
    layout,
    selected,
    runId
  );
  const closeRun = () => {
    setSelected(null);
    updateUrl(filters, null);
  };
  const detail = (
    <WorkflowRunDetailPanel
      actor={actor}
      autoRefresh={autoRefresh}
      key={`${profile.id}:${profile.revision}:${runId}`}
      profile={profile}
      runId={runId}
      timeZone={options.data?.timeZone}
    />
  );
  return (
    <>
      {ready ? (
        <LogFilters
          featureKeys={options.data?.featureKeys ?? []}
          initialValues={filters}
          modules={options.data?.modules ?? []}
          onSubmit={(next) => {
            setFilters(next);
            setCursors([{}]);
            setPage(0);
            setSelected(null);
            updateUrl(next, null);
          }}
          trailing={
            <label
              className="text-wz-fg flex items-center gap-2 text-[13px] max-xl:min-h-10"
              htmlFor="workflow-auto-refresh"
            >
              <Switch
                checked={autoRefresh}
                id="workflow-auto-refresh"
                onCheckedChange={(checked) => setAutoRefresh(checked)}
              />
              Auto-refresh
              <span className="text-wz-fg-6 text-[12.5px] tabular-nums">
                10s active · 1m idle
              </span>
            </label>
          }
        />
      ) : (
        <Skeleton className="h-[58px] rounded-[12px]" />
      )}
      <div className="border-wz-line-2 bg-wz-panel grid min-h-[480px] overflow-hidden rounded-[12px] border max-sm:min-h-0 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section
          aria-label="Workflow runs"
          className={cn(
            "border-wz-line-2 flex min-w-0 flex-col border-b lg:border-r lg:border-b-0",
            { hidden: hideList }
          )}
        >
          <header className="border-wz-line-2 flex h-10 flex-none items-center gap-2 border-b px-4">
            <h2 className="text-wz-fg-6 m-0 flex-1 text-[11.5px] font-medium tracking-[0.06em] uppercase">
              Workflow runs
            </h2>
            <p className="text-wz-fg-6 m-0 text-[12px] tabular-nums">
              {runs.length} {runs.length === 1 ? "run" : "runs"} · Page{" "}
              {page + 1}
            </p>
          </header>
          {list.error ? (
            <div className="space-y-3 p-4">
              <ErrorNotice message={list.error.message} />
              <Button
                onClick={() =>
                  refreshView(
                    list.refetch({ throwOnError: true }),
                    "workflow logs"
                  )
                }
                size="sm"
                type="button"
                variant="outline"
              >
                Try again
              </Button>
            </div>
          ) : null}
          {list.isPending ? (
            <div className="space-y-3 p-4" role="status">
              <span className="sr-only">Loading {profile.name}…</span>
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : null}
          <div className="max-h-[820px] min-h-0 flex-1 overflow-y-auto max-lg:max-h-none">
            {runs.map((run) => (
              <button
                aria-label={`Open workflow ${run.title || run.id}`}
                aria-pressed={activeId === run.id}
                className={cn(
                  "border-wz-line-1 hover:bg-wz-subtle focus-visible:ring-wz-accent flex w-full flex-col items-stretch gap-1.5 border-0 border-b bg-transparent px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
                  activeId === run.id &&
                    "bg-wz-surface hover:bg-wz-surface shadow-[inset_2px_0_0_var(--wz-accent)]"
                )}
                key={run.id}
                onClick={() => {
                  setSelected(run.id);
                  updateUrl(filters, run.id);
                }}
                type="button"
              >
                <span className="flex items-center gap-2">
                  <RunStatusPill status={run.status} />
                  <span className="flex-1" />
                  <span className="text-wz-fg-6 text-[12px] tabular-nums">
                    {formatLogDate(
                      run.createdAt,
                      false,
                      options.data?.timeZone
                    )}
                  </span>
                </span>
                <span className="text-wz-fg line-clamp-2 text-[13.5px] font-[550] break-words">
                  {run.title || run.id}
                </span>
                <span className="text-wz-fg-4 truncate text-[12px]">
                  <span className="font-mono">
                    {run.workflowKey || run.featureKey || run.module}
                  </span>
                  {" · "}
                  {run.actor?.email || "system"}
                </span>
                <span className="text-wz-fg-4 flex flex-wrap gap-x-3 text-[12px] tabular-nums">
                  <span>{formatDuration(run.durationMs)}</span>
                  <span>{run.logCount ?? 0} logs</span>
                  <span
                    className={
                      run.warningCount > 0 ? "text-wz-amber-2" : undefined
                    }
                  >
                    {run.warningCount ?? 0} warnings
                  </span>
                  <span
                    className={run.errorCount > 0 ? "text-wz-red-3" : undefined}
                  >
                    {run.errorCount ?? 0} errors
                  </span>
                </span>
              </button>
            ))}
            {!(list.isPending || list.error) && runs.length === 0 ? (
              <p className="border-wz-line-2 bg-wz-panel text-wz-fg-4 m-4 rounded-[10px] border p-[18px] text-center text-[13px]">
                No workflow runs match these filters.
              </p>
            ) : null}
          </div>
          <footer className="border-wz-line-2 mt-auto flex flex-none items-center gap-1.5 border-t py-2.5 pr-3 pl-4">
            <span className="text-wz-fg-6 flex-1 text-[12px] tabular-nums">
              {footerLabel}
            </span>
            <Button
              className="h-7 px-2.5 text-[12.5px]"
              disabled={page === 0 || list.isFetching}
              onClick={() => {
                setPage((current) => current - 1);
                setSelected(null);
                updateUrl(filters, null);
              }}
              type="button"
              variant="ghost"
            >
              Newer
            </Button>
            <Button
              className="h-7 px-2.5 text-[12.5px]"
              disabled={!list.data?.next || list.isFetching}
              onClick={() => {
                if (!list.data?.next) {
                  return;
                }
                setCursors((current) => [
                  ...current.slice(0, page + 1),
                  list.data.next as Cursor,
                ]);
                setPage((current) => current + 1);
                setSelected(null);
                updateUrl(filters, null);
              }}
              type="button"
              variant="ghost"
            >
              Older
            </Button>
          </footer>
        </section>
        {inline ? (
          <RunDetailColumn onBack={closeRun} showBack={layout === "phone"}>
            {detail}
          </RunDetailColumn>
        ) : null}
        {drawer ? <RunDrawer onClose={closeRun}>{detail}</RunDrawer> : null}
      </div>
    </>
  );
}
