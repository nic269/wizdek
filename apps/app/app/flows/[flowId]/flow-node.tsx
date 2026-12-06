"use client";

import { cn } from "@repo/design-system";
import { Handle, type NodeProps, Position } from "@xyflow/react";
import { createContext, useContext } from "react";
import { summarizeItems } from "../../lib/run-items";
import {
  asCategory,
  CATEGORY_LABELS,
  CategoryChip,
  categoryStyle,
} from "../node-visuals";
import type { CanvasNode } from "./flow-definition-mapping";
import { specsByType } from "./node-defaults";
import { summarizeNode } from "./node-summary";
import { outputsOf } from "./use-flow-editor";

/** The first validation issue of each node id; such a node gets a red dot. */
export const NodeIssuesContext = createContext<ReadonlyMap<string, string>>(
  new Map()
);

/** The output handles of each node id that already lead somewhere. */
export const ConnectedOutputsContext = createContext<
  ReadonlyMap<string, ReadonlySet<string>>
>(new Map());

export interface NodeRunOverlay {
  /** Items at this node in each status. */
  counts: Record<string, number>;
  status: string | null;
}

/** Run progress per node id. Absent in the builder, present in a run trace. */
export const RunOverlayContext = createContext<ReadonlyMap<
  string,
  NodeRunOverlay
> | null>(null);

type Outcome = "succeeded" | "failed" | "unknown" | "running" | "idle";

/** How a step went: unknown items outrank failures, which outrank success. */
export const outcomeOf = (overlay: NodeRunOverlay): Outcome => {
  if ((overlay.counts.UNKNOWN ?? 0) > 0) {
    return "unknown";
  }
  if ((overlay.counts.FAILED ?? 0) > 0 || overlay.status === "FAILED") {
    return "failed";
  }
  if (overlay.status === "RUNNING") {
    return "running";
  }
  return overlay.status === "SUCCEEDED" ? "succeeded" : "idle";
};

/** Spreads handles evenly along the bottom edge of the card. */
const handleOffset = (index: number, count: number) =>
  `${((index + 1) / (count + 1)) * 100}%`;

const HANDLE =
  "!size-2.5 !border-2 !border-wz-surface !bg-wz-border-3 hover:!bg-wz-accent";

/**
 * A step on the canvas: its icon on the group's tint, the group, the name and
 * what it is set to do. In a run trace the last line counts its items and a
 * red badge counts the failed ones.
 */
export function FlowNodeCard({ data, id, selected }: NodeProps<CanvasNode>) {
  const issue = useContext(NodeIssuesContext).get(id);
  const connected = useContext(ConnectedOutputsContext).get(id);
  const overlay = useContext(RunOverlayContext)?.get(id);
  const spec = specsByType.get(data.nodeType);
  const category = asCategory(spec?.category, data.nodeType);
  const outputs = outputsOf(data.nodeType, data.config);
  const title = data.name || spec?.label || data.nodeType;
  const summary =
    summarizeNode(data.nodeType, data.config) || spec?.description || "";
  const items = overlay ? summarizeItems(overlay.counts) : null;
  const itemsLine =
    items === null
      ? summary
      : `${items.total.toLocaleString("en-US")} ${items.total === 1 ? "item" : "items"}`;

  return (
    <div
      className={cn(
        "bg-wz-surface border-wz-border text-wz-fg hover:border-wz-border-3 relative flex items-center gap-2.5 rounded-[12px] border text-left transition-[border-color,box-shadow]",
        overlay ? "h-[60px] w-[220px] px-2.5" : "h-16 w-[240px] px-3",
        selected &&
          "border-wz-accent hover:border-wz-accent shadow-[0_0_0_3px_color-mix(in_srgb,var(--wz-accent)_18%,transparent)]"
      )}
      data-testid={`flow-node-${id}`}
      style={categoryStyle(category)}
    >
      {category === "trigger" ? null : (
        <Handle
          aria-label={`${title} input`}
          className={HANDLE}
          position={Position.Top}
          type="target"
        />
      )}
      <CategoryChip
        category={category}
        nodeType={data.nodeType}
        size={overlay ? 28 : 32}
      />
      <span className="flex min-w-0 flex-1 flex-col">
        {overlay ? null : (
          <span className="text-wz-fg-4 text-[11px]">
            {CATEGORY_LABELS[category]}
          </span>
        )}
        <span
          className={cn(
            "truncate font-medium",
            overlay ? "text-[13px]" : "text-sm"
          )}
        >
          {title}
        </span>
        <span className="text-wz-fg-3 truncate text-xs tabular-nums">
          {itemsLine}
        </span>
      </span>
      {issue !== undefined && !overlay ? (
        <span
          aria-label="Has a problem"
          className="bg-wz-red absolute -top-[5px] -right-[5px] size-3 rounded-full shadow-[0_0_0_3px_var(--wz-panel)]"
          role="img"
          title={issue}
        />
      ) : null}
      {items !== null && items.failed > 0 ? (
        <span className="bg-wz-red-btn absolute -top-2 -right-2 grid h-[18px] place-items-center rounded-full px-1.5 text-[11px] font-semibold text-white tabular-nums">
          {items.failed.toLocaleString("en-US")}
        </span>
      ) : null}
      {outputs.map((output, index) => (
        <Handle
          aria-label={`${title} output ${output}`}
          className={HANDLE}
          id={output}
          key={output}
          position={Position.Bottom}
          style={{ left: handleOffset(index, outputs.length) }}
          type="source"
        >
          {outputs.length > 1 && !connected?.has(output) && !overlay ? (
            <span className="text-wz-fg-4 pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 text-[11px] whitespace-nowrap">
              {output}
            </span>
          ) : null}
        </Handle>
      ))}
    </div>
  );
}
