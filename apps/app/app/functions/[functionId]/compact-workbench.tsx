"use client";

import { ChevronDown, FileCode, SegmentedControl } from "@repo/design-system";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useEffect, useRef, useState } from "react";
import { FileTree } from "./file-tree";
import type { SidePanelTab } from "./side-panel";
import type { FunctionEditor } from "./use-function-editor";

/** Below 1024px the code and each panel tab take the whole width in turn. */
export type CompactView = "code" | SidePanelTab;

export function CompactTabs({
  isRunning,
  onChange,
  view,
}: {
  isRunning: boolean;
  onChange: (view: CompactView) => void;
  view: CompactView;
}) {
  return (
    <div className="border-wz-line-1 flex-none border-b px-3 py-2">
      <SegmentedControl
        aria-label="Function views"
        className="w-full"
        onValueChange={onChange}
        options={[
          { label: "Code", value: "code" },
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
        value={view}
      />
    </div>
  );
}

/**
 * The open file as a button over the editor (phones); it opens the file
 * tree in a sheet, which closes once another file opens.
 */
export function FilePicker({
  canManage,
  editor,
}: {
  canManage: boolean;
  editor: FunctionEditor;
}) {
  const [open, setOpen] = useState(false);
  const opened = useRef(editor.activePath);
  useEffect(() => {
    if (opened.current !== editor.activePath) {
      opened.current = editor.activePath;
      setOpen(false);
    }
  }, [editor.activePath]);
  const dirty = editor.activePath
    ? editor.dirtyPaths.has(editor.activePath)
    : false;
  return (
    <>
      <div className="border-wz-line-1 flex flex-none items-center gap-2 border-b px-3 py-2">
        <button
          aria-haspopup="dialog"
          className="border-wz-border bg-wz-panel text-wz-fg hover:bg-wz-active focus-visible:ring-wz-accent inline-flex h-10 min-w-0 items-center gap-2 rounded-[10px] border px-3 font-mono text-[13px] outline-none focus-visible:ring-2"
          onClick={() => setOpen(true)}
          type="button"
        >
          <FileCode aria-hidden="true" className="text-wz-fg-4 size-4" />
          <span className="truncate">
            {editor.activePath ?? "Choose a file"}
          </span>
          {dirty ? (
            <>
              <span
                aria-hidden="true"
                className="bg-wz-amber size-1.5 flex-none rounded-full"
              />
              <span className="sr-only">(unsaved)</span>
            </>
          ) : null}
          <ChevronDown
            aria-hidden="true"
            className="text-wz-fg-4 size-3.5 flex-none"
          />
        </button>
      </div>
      <Sheet onOpenChange={setOpen} open={open}>
        <SheetContent side="right">
          <SheetHeader className="border-wz-line-2 border-b px-5 pt-[18px] pb-4">
            <SheetTitle>Files</SheetTitle>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-4">
            <FileTree canManage={canManage} editor={editor} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
