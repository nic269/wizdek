"use client";

import { apiClient } from "@repo/api/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { isRunActive } from "../../../../lib/queries";

export const RUN_POLL_INTERVAL_MS = 2000;

export type RunDetail = Awaited<
  ReturnType<typeof apiClient.flows.runs.get>
>["data"];

export const runQueryKey = (runId: string) => ["flow-run", runId] as const;

/**
 * Loads a run and keeps it fresh while it can still change. Polling stops
 * by itself once the run reaches a final status. When it gets there, the
 * sidebar's runs, the flows and the runs list refresh at once instead of
 * waiting for their own, slower polling.
 */
/** Loads one run with its per-step summary. */
export const fetchRun = async (runId: string) =>
  (await apiClient.flows.runs.get({ runId })).data;

export const useRunPolling = (runId: string) => {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryFn: () => fetchRun(runId),
    queryKey: runQueryKey(runId),
    refetchInterval: (current) =>
      current.state.data && !isRunActive(current.state.data.run.status)
        ? false
        : RUN_POLL_INTERVAL_MS,
  });
  const status = query.data?.run.status;
  const wasActive = useRef(false);
  useEffect(() => {
    if (status === undefined) {
      return;
    }
    const active = isRunActive(status);
    if (wasActive.current && !active) {
      for (const key of ["org-runs", "flows", "flow-runs"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    }
    wasActive.current = active;
  }, [queryClient, status]);
  return query;
};
