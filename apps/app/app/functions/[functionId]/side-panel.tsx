"use client";

import { cn, SegmentedControl } from "@repo/design-system";
import type { ReactNode } from "react";

export type SidePanelTab = "run" | "output" | "history";

/**
 * The workbench's right-hand panel: one tab shown at a time. Compact, it
 * fills the width and the workbench's own tabs pick what it shows.
 */
export function SidePanel({
  children,
  compact = false,
  isRunning,
  onTabChange,
  tab,
}: {
  children: ReactNode;
  compact?: boolean;
  /** Puts a pulsing dot on Output while a run is going. */
  isRunning: boolean;
  onTabChange: (tab: SidePanelTab) => void;
  tab: SidePanelTab;
}) {
  return (
    <aside
      aria-label="Function panel"
      className={cn(
        "border-wz-line-1 bg-wz-inset flex flex-col",
        compact ? "min-w-0 flex-1" : "w-[360px] flex-none border-l"
      )}
    >
      <div
        className={cn(
          "border-wz-line-1 flex h-10 flex-none items-center border-b px-2",
          compact && "hidden"
        )}
      >
        <SegmentedControl
          aria-label="Function panel"
          onValueChange={onTabChange}
          options={[
            { label: "Run", value: "run" },
            {
              label: (
                <span className="inline-flex items-center gap-1.5">
                  Output
                  {isRunning ? (
                    <span
                      aria-hidden="true"
                      className="bg-wz-accent wz-pulse size-1.5 rounded-full"
                    />
                  ) : null}
                </span>
              ),
              value: "output",
            },
            { label: "History", value: "history" },
          ]}
          value={tab}
        />
      </div>
      {/* Positioned, so the hidden inputs of checkboxes and selects scroll
          with this panel instead of stretching the page around it. */}
      <div
        className={cn(
          "relative flex min-h-0 flex-1 flex-col overflow-y-auto",
          compact && "pb-24"
        )}
      >
        {children}
      </div>
    </aside>
  );
}
