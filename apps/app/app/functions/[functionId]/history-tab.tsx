"use client";

import {
  Button,
  cn,
  ErrorAlert,
  notifyAction,
  Shimmer,
} from "@repo/design-system";
import { formatRelative } from "../../lib/format";
import { actionLabel } from "./action-form";
import { formatRunDuration } from "./output-tab";
import { RUN_STATUS, TRIGGER_LABELS } from "./run-status";
import type { CodeFunction } from "./use-function-editor";
import { useFunctionRuns } from "./use-function-run";

/** Past runs; choosing one shows it on the Output tab. */
export function HistoryTab({
  fn,
  onSelect,
  selectedRunId,
}: {
  fn: CodeFunction;
  onSelect: (runId: string) => void;
  selectedRunId: string | null;
}) {
  const runs = useFunctionRuns(fn.id);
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
    return <p className="text-wz-fg-4 m-0 p-4 text-[13px]">No runs yet.</p>;
  }

  return (
    <div className="flex flex-col p-2">
      <ul aria-label="Runs" className="m-0 flex list-none flex-col p-0">
        {all.map((run) => {
          const status = RUN_STATUS[run.status];
          const exit =
            run.exitCode === null ? status.label : `Exit ${run.exitCode}`;
          return (
            <li key={run.id}>
              <button
                aria-current={run.id === selectedRunId ? "true" : undefined}
                className={cn(
                  "hover:bg-wz-hover text-wz-fg flex w-full items-center gap-2.5 rounded-[8px] border-0 bg-transparent px-2 py-2.5 text-left text-[13px]",
                  run.id === selectedRunId && "bg-wz-active"
                )}
                data-testid={`history-run-${run.number}`}
                onClick={() => onSelect(run.id)}
                type="button"
              >
                <span
                  className={cn(
                    "size-[7px] flex-none rounded-full",
                    status.dot
                  )}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">
                    {actionLabel(fn, run.actionKey)}
                    <span className="sr-only">, {status.label}</span>
                  </span>
                  <span className="text-wz-fg-4 truncate font-mono text-[12px]">
                    #{run.number} · {exit} · {formatRunDuration(run.durationMs)}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-0.5">
                  <span className="text-wz-fg-3 border-wz-border rounded-full border px-1.5 text-[11px]">
                    {TRIGGER_LABELS[run.trigger]}
                  </span>
                  <span className="text-wz-fg-4 text-[12px]">
                    {run.startedByName ? `${run.startedByName} · ` : ""}
                    {formatRelative(run.createdAt)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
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
