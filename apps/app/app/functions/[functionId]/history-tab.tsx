"use client";

import {
  Button,
  cn,
  ErrorAlert,
  notifyAction,
  Shimmer,
  StatusBadge,
} from "@repo/design-system";
import { formatRelative } from "../../lib/format";
import { formatRunDuration } from "./output-tab";
import { useFunctionRuns } from "./use-function-run";

const TRIGGER_LABELS = {
  FLOW: "Flow",
  HTTP: "HTTP",
  MANUAL: "Manual",
  SCHEDULE: "Schedule",
} as const;

/** Past runs; choosing one shows it on the Output tab. */
export function HistoryTab({
  functionId,
  onSelect,
  selectedRunId,
}: {
  functionId: string;
  onSelect: (runId: string) => void;
  selectedRunId: string | null;
}) {
  const runs = useFunctionRuns(functionId);
  const all = runs.data?.pages.flatMap((page) => page.data) ?? [];

  if (runs.isLoading) {
    return (
      <div className="space-y-3 p-4" role="status">
        <span className="sr-only">Loading runs</span>
        <Shimmer className="w-3/4" />
        <Shimmer className="w-2/3" />
        <Shimmer className="w-3/4" />
      </div>
    );
  }
  if (runs.isError) {
    return (
      <div className="p-4">
        <ErrorAlert
          onRetry={() =>
            notifyAction(runs.refetch({ throwOnError: true }), {
              error: "Could not load runs",
              loading: "Refreshing runs…",
              success: "Runs refreshed",
            })
          }
          title="Couldn't load the runs."
        />
      </div>
    );
  }
  if (all.length === 0) {
    return <p className="text-muted-foreground p-4 text-sm">No runs yet.</p>;
  }

  return (
    <div className="flex flex-col">
      <ul aria-label="Runs" className="divide-border divide-y">
        {all.map((run) => (
          <li key={run.id}>
            <button
              className={cn(
                "hover:bg-hover flex w-full items-center gap-3 px-4 py-2.5 text-left",
                run.id === selectedRunId && "bg-hover"
              )}
              data-testid={`history-run-${run.number}`}
              onClick={() => onSelect(run.id)}
              type="button"
            >
              <span className="w-9 shrink-0 text-sm font-medium tabular-nums">
                #{run.number}
              </span>
              <StatusBadge status={run.status} />
              <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
                {run.actionKey ? `${run.actionKey} · ` : ""}
                {TRIGGER_LABELS[run.trigger]}
                {run.startedByName ? ` · ${run.startedByName}` : ""} ·{" "}
                {formatRelative(run.createdAt)}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {formatRunDuration(run.durationMs)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {runs.hasNextPage ? (
        <Button
          className="m-3"
          disabled={runs.isFetchingNextPage}
          onClick={() =>
            notifyAction(runs.fetchNextPage({ throwOnError: true }), {
              error: "Could not load runs",
              loading: "Loading more runs…",
              success: "Runs loaded",
            })
          }
          size="sm"
          type="button"
          variant="outline"
        >
          {runs.isFetchingNextPage ? "Loading…" : "Load older runs"}
        </Button>
      ) : null}
    </div>
  );
}
