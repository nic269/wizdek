import { summarizeItems } from "../../../lib/run-items";
import { summarizeNode } from "../node-summary";

/** What a run's status looks like: its words, colour and dot. */
export interface RunTone {
  /** The status pill of a run trace. */
  chip: string;
  dot: string;
  fg: string;
  pulse: boolean;
  short: string;
}

const TONES: Record<string, RunTone> = {
  CANCELED: {
    chip: "text-wz-fg-3 bg-wz-raised",
    dot: "bg-wz-fg-4",
    fg: "text-wz-fg-3",
    pulse: false,
    short: "Stopped",
  },
  FAILED: {
    chip: "text-wz-red-3 bg-[color-mix(in_srgb,var(--wz-red)_10%,transparent)]",
    dot: "bg-wz-red",
    fg: "text-wz-red-3",
    pulse: false,
    short: "Failed",
  },
  PARTIALLY_FAILED: {
    chip: "text-wz-red-3 bg-[color-mix(in_srgb,var(--wz-red)_10%,transparent)]",
    dot: "bg-wz-red",
    fg: "text-wz-red-3",
    pulse: false,
    short: "Failed items",
  },
  QUEUED: {
    chip: "text-wz-accent-3 bg-[color-mix(in_srgb,var(--wz-accent)_14%,transparent)]",
    dot: "bg-wz-accent",
    fg: "text-wz-accent-3",
    pulse: true,
    short: "Queued",
  },
  RUNNING: {
    chip: "text-wz-accent-3 bg-[color-mix(in_srgb,var(--wz-accent)_14%,transparent)]",
    dot: "bg-wz-accent",
    fg: "text-wz-accent-3",
    pulse: true,
    short: "Running",
  },
  SUCCEEDED: {
    chip: "text-wz-green-2 bg-[color-mix(in_srgb,var(--wz-green)_10%,transparent)]",
    dot: "bg-wz-green",
    fg: "text-wz-fg-3",
    pulse: false,
    short: "Succeeded",
  },
};

export const runTone = (status: string): RunTone =>
  TONES[status] ?? (TONES.QUEUED as RunTone);

const count = (value: number) => value.toLocaleString("en-US");

/** "Running · 87 / 220", "12 of 340 failed", "Succeeded" or "Stopped". */
export const runStatusLine = (
  status: string,
  counts: Record<string, number>
) => {
  const { failed, running, total } = summarizeItems(counts);
  if (status === "RUNNING") {
    return `Running · ${count(total - running)} / ${count(total)}`;
  }
  if ((status === "FAILED" || status === "PARTIALLY_FAILED") && failed > 0) {
    return `${count(failed)} of ${count(total)} failed`;
  }
  return runTone(status).short;
};

/** How far a running run is, from 0 to 100. */
export const runProgress = (counts: Record<string, number>) => {
  const { running, total } = summarizeItems(counts);
  return total === 0 ? 0 : Math.round(((total - running) / total) * 100);
};

/** "87 / 220" while items wait, else the item count. */
export const runItemsLine = (counts: Record<string, number>) => {
  const { running, total } = summarizeItems(counts);
  return `${count(total - running)} / ${count(total)}`;
};

const TRIGGER_NAMES: Record<string, string> = {
  manual: "Manual",
  schedule: "Schedule",
  webhook: "Webhook",
};

export const runTriggerName = (triggerType: string) =>
  TRIGGER_NAMES[triggerType] ?? triggerType;

/**
 * Who or what started a run: the person, the webhook topic or the schedule.
 */
export const runStarter = (run: {
  startedByName: string | null;
  triggerConfig: Record<string, unknown> | null;
  triggerType: string;
}) => {
  if (run.startedByName) {
    return run.startedByName;
  }
  const detail = run.triggerConfig
    ? summarizeNode(`trigger.${run.triggerType}`, run.triggerConfig)
    : "";
  return detail || runTriggerName(run.triggerType);
};
