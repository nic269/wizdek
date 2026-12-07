export interface WorkflowActor {
  email: string;
  id: string;
  name: string;
  roleCode?: string;
}
export interface WorkflowRun {
  actor: WorkflowActor | null;
  completedAt: string | null;
  createdAt: string;
  durationMs: number | null;
  errorCount: number;
  featureKey: string;
  id: string;
  logCount: number;
  module: string;
  startedAt: string;
  status: string;
  summary?: unknown;
  targetId: string | null;
  targetType: string | null;
  title: string;
  warningCount: number;
  workflowKey: string;
}
export interface WorkflowLog {
  createdAt: string;
  durationMs: number | null;
  errorCode: string | null;
  errorDetails: unknown;
  errorMessage: string | null;
  errorName: string | null;
  event: string;
  id: string;
  level: string;
  message: string;
  metadata: unknown;
  operationName: string | null;
  rowNumber: number | null;
  sequence: number;
  shopDomain: string | null;
  stage: string;
  status: string;
  targetId: string | null;
  targetType: string | null;
}
export interface WorkflowDetail {
  logs: WorkflowLog[];
  nextSequence: number | null;
  run: WorkflowRun;
}
export function formatDuration(value: number | null | undefined) {
  if (value === null || value === undefined) {
    return "—";
  }
  if (value < 1000) {
    return `${value}ms`;
  }
  return `${(value / 1000).toFixed(1)}s`;
}
/** "7 Dec 2026, 16:33:07", or "16:33:07" for the time alone. */
export function formatLogDate(
  value: string | number | null | undefined,
  timeOnly = false,
  timeZone?: string
) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("en-GB", {
    ...(timeOnly ? {} : { day: "numeric", month: "short", year: "numeric" }),
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    second: "2-digit",
    timeZone,
  }).format(date);
}
export function formatLogLabel(value: string) {
  return value
    .replace(/[._-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
