"use client";

import { SegmentedControl } from "@repo/design-system";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useState } from "react";
import { SettingsTab } from "./settings-tab";
import { TriggersTab } from "./triggers-tab";
import type { CodeFunction, FunctionEditor } from "./use-function-editor";
import { VariablesTab } from "./variables-tab";

type SettingsSection = "general" | "triggers" | "variables";

const SECTIONS: { label: string; value: SettingsSection }[] = [
  { label: "General", value: "general" },
  { label: "Triggers", value: "triggers" },
  { label: "Variables", value: "variables" },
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
      <SheetContent className="gap-0 p-0" side="right">
        <SheetHeader className="gap-0.5 border-b-0 px-5 pb-0">
          <SheetTitle>Function settings</SheetTitle>
          <SheetDescription className="truncate">
            Settings, triggers and variables for {fn.name}.
          </SheetDescription>
        </SheetHeader>
        <div className="border-wz-active flex-none border-b px-5 pt-3.5 pb-3">
          <SegmentedControl
            aria-label="Settings sections"
            onValueChange={setSection}
            options={SECTIONS}
            value={section}
          />
        </div>
        {section === "general" ? (
          <SettingsTab
            canManage={canManage}
            canRun={canRun}
            editor={editor}
            fn={fn}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          // Positioned, so hidden form inputs scroll with the drawer.
          <SheetBody className="relative p-5">
            {section === "triggers" ? (
              <TriggersTab canManage={canManage} fn={fn} />
            ) : (
              <VariablesTab
                canManage={canManage}
                functionId={fn.id}
                functionName={fn.name}
                organizationId={fn.organizationId}
              />
            )}
          </SheetBody>
        )}
      </SheetContent>
    </Sheet>
  );
}
