import type { FunctionRunState } from "./use-function-run";

type RunStatus = NonNullable<FunctionRunState["run"]>["status"];

/** How a run's status reads, and the color of its dot. */
export const RUN_STATUS: Record<RunStatus, { dot: string; label: string }> = {
  CANCELED: { dot: "bg-wz-fg-4", label: "Canceled" },
  FAILED: { dot: "bg-wz-red", label: "Failed" },
  QUEUED: { dot: "bg-wz-accent wz-pulse", label: "Queued" },
  RUNNING: { dot: "bg-wz-accent wz-pulse", label: "Running" },
  SUCCEEDED: { dot: "bg-wz-green", label: "Succeeded" },
  TIMED_OUT: { dot: "bg-wz-red", label: "Timed out" },
};

export const TRIGGER_LABELS = {
  FLOW: "Flow",
  HTTP: "HTTP",
  MANUAL: "Manual",
  SCHEDULE: "Schedule",
} as const;
