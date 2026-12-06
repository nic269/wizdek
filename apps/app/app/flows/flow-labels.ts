import { formatRelative } from "../lib/format";
import type { FlowListItem } from "../lib/queries";
import { summarizeItems } from "../lib/run-items";
import { summarizeNode } from "./[flowId]/node-summary";
import { triggerName } from "./trigger-names";

/**
 * Where a flow stands in the list: archived, active on at least one store,
 * or a draft that runs nowhere yet.
 */
export type FlowState = "ACTIVE" | "ARCHIVED" | "DRAFT";

export const flowState = (flow: FlowListItem): FlowState => {
  if (flow.status === "ARCHIVED") {
    return "ARCHIVED";
  }
  return flow.activeStoreCount > 0 ? "ACTIVE" : "DRAFT";
};

const plural = (count: number, word: string) =>
  `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`;

/** "Active on 3 stores", "Draft" or "Archived". */
export const flowStateLabel = (flow: FlowListItem) => {
  const state = flowState(flow);
  if (state === "ACTIVE") {
    return `Active on ${plural(flow.activeStoreCount, "store")}`;
  }
  return state === "DRAFT" ? "Draft" : "Archived";
};

/** "Webhook · orders/create", "Schedule · 0 2 * * *" or "Manual". */
export const triggerLine = (flow: FlowListItem) => {
  const name = triggerName(flow.triggerType);
  const detail =
    flow.triggerType && flow.triggerConfig
      ? summarizeNode(flow.triggerType, flow.triggerConfig)
      : "";
  return detail && detail !== "No inputs" ? `${name} · ${detail}` : name;
};

export const stepsLabel = (flow: FlowListItem) =>
  plural(flow.stepCount, "step");

export type LastRunTone = "accent" | "red" | "green" | "neutral" | "none";

/** The last run in one line, with the tone of its dot. */
export const lastRunLine = (
  flow: FlowListItem
): { pulse: boolean; text: string; tone: LastRunTone } => {
  const run = flow.lastRun;
  if (!run) {
    return { pulse: false, text: "No runs", tone: "none" };
  }
  const when = formatRelative(run.completedAt ?? run.createdAt);
  const { failed, running, total } = summarizeItems(run.itemCounts);
  switch (run.status) {
    case "RUNNING":
      return {
        pulse: true,
        text: `Running · ${(total - running).toLocaleString("en-US")} / ${total.toLocaleString("en-US")} items`,
        tone: "accent",
      };
    case "QUEUED":
      return { pulse: true, text: "Queued", tone: "accent" };
    case "FAILED":
    case "PARTIALLY_FAILED":
      return {
        pulse: false,
        text:
          failed > 0
            ? `${failed.toLocaleString("en-US")} failed · ${when}`
            : `Failed · ${when}`,
        tone: "red",
      };
    case "CANCELED":
      return { pulse: false, text: `Canceled · ${when}`, tone: "neutral" };
    default:
      return { pulse: false, text: `Succeeded · ${when}`, tone: "green" };
  }
};

/** "Anh · 3 days ago", or the time alone when nobody is on record. */
export const updatedLine = (flow: FlowListItem) => {
  const when = formatRelative(flow.updatedAt);
  return flow.updatedByName ? `${flow.updatedByName} · ${when}` : when;
};
