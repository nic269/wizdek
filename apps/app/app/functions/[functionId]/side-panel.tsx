"use client";

import { SegmentedControl } from "@repo/design-system";
import type { ReactNode } from "react";

export type SidePanelTab = "run" | "output" | "history";

/** The workbench's right-hand panel: one tab shown at a time. */
export function SidePanel({
  children,
  isRunning,
  onTabChange,
  tab,
}: {
  children: ReactNode;
  /** Puts a pulsing dot on Output while a run is going. */
  isRunning: boolean;
  onTabChange: (tab: SidePanelTab) => void;
  tab: SidePanelTab;
}) {
  return (
    <aside
      aria-label="Function panel"
      className="border-wz-line-1 bg-wz-inset flex w-[360px] flex-none flex-col border-l"
    >
      <div className="border-wz-line-1 flex h-10 flex-none items-center border-b px-2">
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
      <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
        {children}
      </div>
    </aside>
  );
}
