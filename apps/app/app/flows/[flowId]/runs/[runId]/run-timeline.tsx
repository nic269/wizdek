"use client";

import { cn } from "@repo/design-system";
import type { FlowDefinition } from "@repo/flows/definition";
import { asCategory, CategoryChip } from "../../../node-visuals";
import { specsByType } from "../../node-defaults";
import { stepBars, stepNote } from "./trace-model";
import type { RunDetail } from "./use-run-polling";

type FlowNode = FlowDefinition["nodes"][number];

const StepRow = ({
  active,
  node,
  onPick,
  summary,
}: {
  active: boolean;
  node: FlowNode;
  onPick: () => void;
  summary: RunDetail["nodes"][string] | undefined;
}) => {
  const spec = specsByType.get(node.type);
  const bars = stepBars(summary);
  const total = Math.max(
    1,
    bars.reduce((sum, bar) => sum + bar.count, 0)
  );
  const failed = (summary?.counts.FAILED ?? 0) > 0;
  return (
    <button
      aria-pressed={active}
      className={cn(
        "border-wz-line-1 hover:bg-wz-subtle text-wz-fg grid w-full grid-cols-[32px_minmax(0,1fr)_minmax(0,1.1fr)] items-center gap-3 border-0 border-t px-4 py-3 text-left",
        active ? "bg-wz-surface hover:bg-wz-surface" : "bg-transparent"
      )}
      onClick={onPick}
      type="button"
    >
      <CategoryChip
        category={asCategory(spec?.category, node.type)}
        nodeType={node.type}
        size={28}
      />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">
          {node.name || spec?.label || node.type}
        </span>
        <span className="text-wz-fg-4 truncate text-xs">
          {spec?.label ?? node.type}
        </span>
      </span>
      <span className="flex min-w-0 flex-col gap-1.5">
        <span
          aria-hidden="true"
          className="bg-wz-line-2 flex h-1.5 overflow-hidden rounded-full"
        >
          {bars.map((bar) => (
            <span
              key={bar.key}
              style={{
                background: bar.colour,
                width: `${(bar.count / total) * 100}%`,
              }}
            />
          ))}
        </span>
        <span
          className={cn(
            "text-xs tabular-nums",
            failed ? "text-wz-red-3" : "text-wz-fg-4"
          )}
        >
          {stepNote(summary)}
        </span>
      </span>
    </button>
  );
};

/** The run's steps in order. Clicking one scopes the items to it. */
export function RunTimeline({
  nodes,
  onSelectStep,
  selectedStep,
  steps,
}: {
  nodes: RunDetail["nodes"];
  onSelectStep: (nodeId: string | null) => void;
  selectedStep: string | null;
  steps: FlowNode[];
}) {
  return (
    <ol aria-label="Steps" className="m-0 list-none p-0">
      {steps.map((node) => (
        <li key={node.id}>
          <StepRow
            active={selectedStep === node.id}
            node={node}
            onPick={() =>
              onSelectStep(selectedStep === node.id ? null : node.id)
            }
            summary={nodes[node.id]}
          />
        </li>
      ))}
    </ol>
  );
}
