"use client";

import {
  ChevronRight,
  CornerDownRight,
  cn,
  Info,
  Plus,
  TriangleAlert,
} from "@repo/design-system";
import { useContext, useMemo } from "react";
import {
  asCategory,
  CATEGORY_LABELS,
  CategoryChip,
  categoryStyle,
} from "../node-visuals";
import { NodeIssuesContext } from "./flow-node";
import { type OutlineRow, outlineRows, type Slot } from "./flow-outline";
import { specsByType } from "./node-defaults";
import { summarizeNode } from "./node-summary";
import { type FlowEditor, outputsOfNode } from "./use-flow-editor";

/** Each level of a branch sits this much further in. */
const INDENT = 20;

const rowKey = (row: OutlineRow, index: number) => {
  if (row.kind === "step" || row.kind === "join") {
    return `${row.kind}-${row.node.id}-${index}`;
  }
  return `${row.kind}-${row.slot.afterId}-${row.slot.handle}-${index}`;
};

const Step = ({
  node,
  onOpen,
}: {
  node: Extract<OutlineRow, { kind: "step" }>["node"];
  onOpen: () => void;
}) => {
  const issue = useContext(NodeIssuesContext).get(node.id);
  const spec = specsByType.get(node.data.nodeType);
  const category = asCategory(spec?.category, node.data.nodeType);
  const title = node.data.name || spec?.label || node.data.nodeType;
  const summary =
    summarizeNode(node.data.nodeType, node.data.config) ||
    spec?.description ||
    "";
  return (
    <button
      aria-label={`${title}, ${CATEGORY_LABELS[category]}${issue ? ", has a problem" : ""}. Edit step`}
      className="border-wz-border bg-wz-surface text-wz-fg hover:border-wz-border-3 focus-visible:ring-wz-accent relative flex min-h-14 w-full items-center gap-3 rounded-[12px] border py-2.5 pr-1.5 pl-3 text-left outline-none focus-visible:ring-2"
      onClick={onOpen}
      style={categoryStyle(category)}
      type="button"
    >
      <CategoryChip category={category} nodeType={node.data.nodeType} />
      <span className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium">{title}</span>
          <span className="text-wz-fg-4 flex-none text-[11.5px]">
            {CATEGORY_LABELS[category]}
          </span>
        </span>
        <span
          className={cn(
            "truncate text-[12px]",
            issue ? "text-wz-red-3" : "text-wz-fg-3"
          )}
        >
          {issue ?? summary}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="text-wz-fg-4 size-4 w-7" />
    </button>
  );
};

const AddButton = ({
  disabled,
  label,
  onClick,
  wide,
}: {
  disabled: boolean;
  label: string;
  onClick: () => void;
  wide: boolean;
}) => (
  <button
    aria-label={label}
    className="text-wz-fg-3 hover:text-wz-fg focus-visible:ring-wz-accent inline-flex h-11 items-center gap-2 rounded-[10px] border-0 bg-transparent px-2 text-[12.5px] outline-none focus-visible:ring-2 disabled:opacity-40"
    disabled={disabled}
    onClick={onClick}
    type="button"
  >
    <span className="border-wz-border bg-wz-panel grid size-[26px] place-items-center rounded-full border">
      <Plus aria-hidden="true" className="size-3.5" />
    </span>
    {wide ? "Add step" : null}
  </button>
);

/**
 * The flow as a list for phones: steps top to bottom, each way out of an If
 * or Switch indented under it, with a button wherever a step can go.
 */
export function FlowOutline({
  canManage,
  editor,
  nodeName,
  onAdd,
  onOpenStep,
  onShowIssues,
}: {
  canManage: boolean;
  editor: FlowEditor;
  nodeName: (id: string) => string;
  onAdd: (slot: Slot | null) => void;
  onOpenStep: (id: string) => void;
  onShowIssues: () => void;
}) {
  const rows = useMemo(
    () => outlineRows(editor.nodes, editor.edges, outputsOfNode),
    [editor.edges, editor.nodes]
  );
  const problems = editor.issues.length;
  return (
    <div className="flex flex-col gap-3 px-4 pt-1 pb-28">
      {problems > 0 ? (
        <button
          className="text-wz-fg focus-visible:ring-wz-accent flex min-h-12 items-center gap-2.5 rounded-[12px] border border-[color-mix(in_srgb,var(--wz-red)_35%,transparent)] bg-[color-mix(in_srgb,var(--wz-red)_10%,transparent)] py-2 pr-2 pl-3 text-left outline-none focus-visible:ring-2"
          onClick={onShowIssues}
          type="button"
        >
          <TriangleAlert
            aria-hidden="true"
            className="text-wz-red-3 size-4 flex-none"
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13px] font-medium">
              {problems === 1 ? "1 problem" : `${problems} problems`} to fix
            </span>
            <span className="text-wz-fg-3 text-[12.5px]">
              The flow saves once they are fixed.
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="text-wz-fg-4 size-4" />
        </button>
      ) : null}
      <section aria-label="Steps" className="flex flex-col">
        {rows.length === 0 ? (
          <div className="border-wz-border text-wz-fg-3 flex flex-col items-center gap-2 rounded-[12px] border border-dashed px-4 py-6 text-center text-[13px]">
            No steps yet. Start with a trigger.
            <AddButton
              disabled={!canManage}
              label="Add the first step"
              onClick={() => onAdd(null)}
              wide
            />
          </div>
        ) : null}
        {rows.map((row, index) => (
          <div
            className={cn(row.depth > 0 && "border-wz-line-2 border-l")}
            key={rowKey(row, index)}
            style={{
              marginLeft: Math.max(row.depth - 1, 0) * INDENT,
              paddingLeft: row.depth > 0 ? INDENT - 8 : 0,
            }}
          >
            {row.kind === "step" ? (
              <Step node={row.node} onOpen={() => onOpenStep(row.node.id)} />
            ) : null}
            {row.kind === "gap" ? (
              <div className={cn("flex", row.end ? "pt-0.5" : "pl-3")}>
                <AddButton
                  disabled={!canManage}
                  label={`Add a step after ${nodeName(row.slot.afterId)}`}
                  onClick={() => onAdd(row.slot)}
                  wide={row.end}
                />
              </div>
            ) : null}
            {row.kind === "branch" ? (
              <div className="flex items-center gap-1 pt-1">
                <span className="bg-wz-raised text-wz-fg-2 inline-flex h-[26px] items-center gap-1.5 rounded-full px-2.5 font-mono text-[12px]">
                  <CornerDownRight aria-hidden="true" className="size-3" />
                  {row.label}
                </span>
                <AddButton
                  disabled={!canManage}
                  label={`Add a step on ${row.label} of ${nodeName(row.slot.afterId)}`}
                  onClick={() => onAdd(row.slot)}
                  wide={false}
                />
                {row.empty ? (
                  <span className="text-wz-fg-4 text-[12.5px]">
                    No steps yet
                  </span>
                ) : null}
              </div>
            ) : null}
            {row.kind === "join" ? (
              <p className="text-wz-fg-3 m-0 flex h-10 items-center gap-2 pl-3 text-[12.5px]">
                <CornerDownRight aria-hidden="true" className="size-3.5" />
                Continues at {nodeName(row.node.id)}
              </p>
            ) : null}
          </div>
        ))}
      </section>
      <p className="bg-wz-inset text-wz-fg-3 m-0 flex gap-2.5 rounded-[12px] p-3 text-[12.5px]">
        <Info aria-hidden="true" className="mt-px size-4 flex-none" />
        <span>
          Steps run top to bottom and each branch is indented under its If. To
          drag steps around the canvas or join two branches into one step, open
          the flow on a tablet or computer.
        </span>
      </p>
    </div>
  );
}
