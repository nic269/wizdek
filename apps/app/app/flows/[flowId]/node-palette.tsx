"use client";

import { Button, Input, Search } from "@repo/design-system";
import { useState } from "react";
import { asCategory, CATEGORY_GROUPS, CategoryChip } from "../node-visuals";
import {
  type FlowAction,
  FUNCTION_ACTION,
  paletteActionId,
} from "./function-actions";
import type { NodeType } from "./use-flow-editor";

/** Carries the node type while a palette entry is dragged onto the canvas. */
export const PALETTE_DRAG_TYPE = "application/x-flow-node-type";

export function NodePalette({
  actions,
  actionsError,
  nodeTypes,
  onAdd,
}: {
  actions: FlowAction[];
  actionsError: string | null;
  nodeTypes: NodeType[];
  /** Adds the node to the right of the existing steps. */
  onAdd: (nodeType: string) => void;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const catalog = [
    ...nodeTypes
      .filter((node) => node.type !== FUNCTION_ACTION)
      .map((node) => ({
        ...node,
        group: asCategory(node.category),
        id: node.type,
      })),
    ...actions.map((action) => ({
      category: "action",
      description: action.functionName,
      group: "function",
      id: paletteActionId(action),
      label: action.label,
      type: FUNCTION_ACTION,
    })),
  ];
  const groups = [
    ...CATEGORY_GROUPS,
    { id: "function", label: "Function actions" },
  ];
  const matches = catalog.filter(
    (nodeType) =>
      !needle ||
      nodeType.label.toLowerCase().includes(needle) ||
      nodeType.description.toLowerCase().includes(needle)
  );

  return (
    <aside
      aria-label="Node palette"
      className="flex min-h-0 w-[232px] flex-none flex-col border-border border-r"
    >
      <div className="relative p-3">
        <Search className="pointer-events-none absolute top-[21px] left-[21px] size-3.5 text-muted-foreground" />
        <Input
          aria-label="Add a step"
          className="h-8 pl-[30px] text-[13px]"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Add a node"
          type="search"
          value={query}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {groups.map((group) => {
          const entries = matches.filter(
            (nodeType) => nodeType.group === group.id
          );
          if (entries.length === 0) {
            return null;
          }
          return (
            <section key={group.id}>
              <h2 className="font-(family-name:--label-font) text-(length:--label-size) px-1.5 pt-2.5 pb-1.5 font-medium text-faint leading-none tracking-(--label-tracking) [text-transform:var(--label-transform)]">
                {group.label}
              </h2>
              {entries.map((nodeType) => (
                <Button
                  aria-label={`Add ${group.id === "function" ? `${nodeType.description} / ` : ""}${nodeType.label}`}
                  className="min-h-8 w-full cursor-grab justify-start gap-2.5 rounded-md px-2 text-left font-normal text-[13px] text-foreground"
                  draggable
                  key={nodeType.id}
                  onClick={() => onAdd(nodeType.id)}
                  onDragStart={(event) => {
                    event.dataTransfer.setData(PALETTE_DRAG_TYPE, nodeType.id);
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  title={
                    group.id === "function"
                      ? `${nodeType.description} / ${nodeType.label}`
                      : nodeType.description
                  }
                  type="button"
                  variant="ghost"
                >
                  <CategoryChip
                    category={asCategory(nodeType.category)}
                    nodeType={nodeType.type}
                    size={22}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="block truncate">{nodeType.label}</span>
                    {group.id === "function" ? (
                      <span className="block truncate text-muted-foreground text-xs">
                        {nodeType.description}
                      </span>
                    ) : null}
                  </span>
                </Button>
              ))}
            </section>
          );
        })}
        {actionsError ? (
          <p className="px-1.5 py-2 text-muted-foreground text-xs">
            Function actions unavailable. {actionsError}
          </p>
        ) : null}
        {matches.length === 0 ? (
          <p className="px-1.5 py-6 text-center text-muted-foreground text-xs">
            No step matches “{query}”.
          </p>
        ) : null}
      </div>
    </aside>
  );
}
