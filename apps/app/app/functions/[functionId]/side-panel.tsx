"use client";

import { NavTabs } from "@repo/design-system";
import type { ReactNode } from "react";

export type SidePanelTab = "run" | "output" | "history";

const TABS: { key: SidePanelTab; label: string }[] = [
  { key: "run", label: "Run" },
  { key: "output", label: "Output" },
  { key: "history", label: "History" },
];

/** The workbench's right-hand panel: one tab shown at a time. */
export function SidePanel({
  children,
  onTabChange,
  tab,
}: {
  children: ReactNode;
  onTabChange: (tab: SidePanelTab) => void;
  tab: SidePanelTab;
}) {
  return (
    <aside className="border-border bg-card flex w-[320px] flex-none flex-col border-l xl:w-[380px]">
      <NavTabs
        aria-label="Function panel"
        className="shrink-0 px-3 xl:px-4"
        tabs={TABS.map(({ key, label }) => ({
          current: tab === key,
          key,
          label,
          onSelect: () => onTabChange(key),
        }))}
      />
      {/* Positioned, so the hidden inputs of checkboxes and selects scroll
          with this panel instead of stretching the page around it. */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
        {children}
      </div>
    </aside>
  );
}
