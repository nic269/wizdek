"use client";

import { Button, NavTabs, X } from "@repo/design-system";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useState } from "react";
import { SettingsTab } from "./settings-tab";
import { TriggersTab } from "./triggers-tab";
import type { CodeFunction, FunctionEditor } from "./use-function-editor";
import { VariablesTab } from "./variables-tab";

type SettingsSection = "general" | "triggers" | "variables";

const SECTIONS: { key: SettingsSection; label: string }[] = [
  { key: "general", label: "General" },
  { key: "triggers", label: "Triggers" },
  { key: "variables", label: "Variables" },
];

/** The function's settings, triggers and variables, in one drawer. */
export function SettingsDrawer({
  canManage,
  canRun,
  editor,
  fn,
  onOpenChange,
  open,
}: {
  canManage: boolean;
  canRun: boolean;
  editor: FunctionEditor;
  fn: CodeFunction;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const [section, setSection] = useState<SettingsSection>("general");
  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[calc(100%_-_1rem)] data-[side=right]:sm:max-w-[480px]"
        showCloseButton={false}
        side="right"
      >
        <div className="border-border flex shrink-0 items-start gap-3 border-b px-5 pt-4 pb-3">
          <div className="min-w-0 flex-1">
            <SheetTitle className="text-base leading-[1.25] font-semibold">
              Function settings
            </SheetTitle>
            <SheetDescription className="truncate">{fn.name}</SheetDescription>
          </div>
          <Button
            aria-label="Close settings"
            onClick={() => onOpenChange(false)}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <X />
          </Button>
        </div>
        <NavTabs
          aria-label="Function settings"
          className="shrink-0 px-5"
          tabs={SECTIONS.map(({ key, label }) => ({
            current: section === key,
            key,
            label,
            onSelect: () => setSection(key),
          }))}
        />
        {/* Positioned, so hidden form inputs scroll with the drawer. */}
        <div className="relative min-h-0 flex-1 overflow-y-auto">
          {section === "general" ? (
            <SettingsTab
              canManage={canManage}
              canRun={canRun}
              editor={editor}
              fn={fn}
            />
          ) : null}
          {section === "triggers" ? (
            <TriggersTab canManage={canManage} fn={fn} />
          ) : null}
          {section === "variables" ? (
            <VariablesTab canManage={canManage} functionId={fn.id} />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
