"use client";

import { Search } from "@repo/design-system";
import { useState } from "react";
import { asCategory, CATEGORY_GROUPS, CategoryChip } from "../node-visuals";
import {
  type FlowAction,
  FUNCTION_ACTION,
  paletteActionId,
} from "./function-actions";
import { SidePanel } from "./side-panel";
import type { NodeType } from "./use-flow-editor";

/** Carries the node type while a palette entry is dragged onto the canvas. */
export const PALETTE_DRAG_TYPE = "application/x-flow-node-type";

/**
 * The steps that can be added, by group. Triggers are offered only while the
 * flow has none, since a flow has exactly one.
 */
export function NodePalette({
  actions,
  actionsError,
  afterName,
  hasTrigger,
  nodeTypes,
  onAdd,
  onClose,
}: {
  actions: FlowAction[];
  actionsError: string | null;
  /** The step a new one goes after, or null on an empty canvas. */
  afterName: string | null;
  hasTrigger: boolean;
  nodeTypes: NodeType[];
  onAdd: (entry: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const catalog = [
    ...nodeTypes
      .filter((node) => node.type !== FUNCTION_ACTION)
      .map((node) => ({
        description: node.description,
        group: asCategory(node.category, node.type),
        id: node.type,
        label: node.label,
        type: node.type,
      })),
    ...actions.map((action) => ({
      description: action.functionName,
      group: "function" as const,
      id: paletteActionId(action),
      label: action.label,
      type: FUNCTION_ACTION,
    })),
  ].filter(
    (entry) =>
      !(hasTrigger && entry.group === "trigger") &&
      (!needle ||
        entry.label.toLowerCase().includes(needle) ||
        entry.description.toLowerCase().includes(needle))
  );

  return (
    <SidePanel
      label="Node palette"
      onClose={onClose}
      side="left"
      subtitle={afterName ? `Adds after ${afterName}` : "Starts the flow"}
      title="Add a step"
    >
      <div className="px-3 pt-2.5 pb-1">
        <label className="border-wz-border bg-wz-inset text-wz-fg-4 focus-within:border-wz-accent flex h-8 items-center gap-2 rounded-[8px] border px-2.5 [&_svg]:size-3.5">
          <Search />
          <input
            aria-label="Search steps"
            className="text-wz-fg placeholder:text-wz-fg-5 min-w-0 flex-1 border-0 bg-transparent text-[13px] outline-0"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search steps"
            value={query}
          />
        </label>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-2 pt-1 pb-3">
        {CATEGORY_GROUPS.map((group) => {
          const entries = catalog.filter((entry) => entry.group === group.id);
          if (entries.length === 0) {
            return null;
          }
          return (
            <section className="flex flex-col gap-0.5" key={group.id}>
              <h2 className="text-wz-fg-4 px-2 pt-1.5 pb-0.5 text-xs font-normal">
                {group.label}
              </h2>
              {entries.map((entry) => (
                <button
                  aria-label={`Add ${group.id === "function" ? `${entry.description} / ` : ""}${entry.label}`}
                  className="hover:bg-wz-active flex w-full items-center gap-2.5 rounded-[8px] px-2 py-[7px] text-left text-[13px]"
                  draggable
                  key={entry.id}
                  onClick={() => onAdd(entry.id)}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(PALETTE_DRAG_TYPE, entry.id);
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  type="button"
                >
                  <CategoryChip
                    category={group.id}
                    nodeType={entry.type}
                    size={26}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{entry.label}</span>
                    <span className="text-wz-fg-4 truncate text-xs">
                      {entry.description}
                    </span>
                  </span>
                </button>
              ))}
            </section>
          );
        })}
        {actionsError ? (
          <p className="text-wz-fg-4 px-2 py-2 text-xs">
            Function actions unavailable. {actionsError}
          </p>
        ) : null}
        {catalog.length === 0 ? (
          <p className="text-wz-fg-4 px-2 py-6 text-center text-xs">
            No step matches “{query}”.
          </p>
        ) : null}
      </div>
    </SidePanel>
  );
}
