"use client";

import { cn, X } from "@repo/design-system";
import type { FunctionEditor } from "./use-function-editor";

const fileName = (path: string) => path.split("/").pop() ?? path;

/** One tab per open file, with a dot while the file has unsaved changes. */
export function EditorTabs({ editor }: { editor: FunctionEditor }) {
  return (
    <div
      aria-label="Open files"
      className="border-wz-line-1 flex h-10 shrink-0 gap-0.5 overflow-x-auto border-b px-2"
      role="tablist"
    >
      {editor.openPaths.map((path) => {
        const isActive = path === editor.activePath;
        const isDirty = editor.dirtyPaths.has(path);
        return (
          <div
            className={cn(
              "group flex shrink-0 items-center font-mono text-[12.5px]",
              isActive
                ? "text-wz-fg shadow-[inset_0_-2px_0_var(--wz-fg)]"
                : "text-wz-fg-4 hover:text-wz-fg"
            )}
            key={path}
          >
            <button
              aria-selected={isActive}
              className="flex h-full items-center gap-2 pr-1 pl-3 outline-none focus-visible:underline"
              onClick={() => editor.open(path)}
              role="tab"
              title={path}
              type="button"
            >
              {fileName(path)}
              {isDirty ? (
                <>
                  <span
                    aria-hidden="true"
                    className="bg-wz-amber size-1.5 rounded-full"
                  />
                  <span className="sr-only">(unsaved)</span>
                </>
              ) : null}
            </button>
            <button
              aria-label={`Close ${path}`}
              className="text-wz-fg-4 hover:bg-wz-hover hover:text-wz-fg mr-1.5 grid size-5 place-items-center rounded opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[active=true]:opacity-100 max-xl:size-8 [@media(hover:none)]:opacity-100"
              data-active={isActive}
              onClick={() => editor.close(path)}
              type="button"
            >
              <X className="size-3" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
