"use client";

import { cn, X } from "@repo/design-system";
import type { FunctionEditor } from "./use-function-editor";

const fileName = (path: string) => path.split("/").pop() ?? path;

/** One tab per open file, with a dot while the file has unsaved changes. */
export function EditorTabs({ editor }: { editor: FunctionEditor }) {
  return (
    <div
      aria-label="Open files"
      className="border-border bg-sunken flex h-9 shrink-0 overflow-x-auto border-b"
      role="tablist"
    >
      {editor.openPaths.map((path) => {
        const isActive = path === editor.activePath;
        const isDirty = editor.dirtyPaths.has(path);
        return (
          <div
            className={cn(
              "group border-border flex shrink-0 items-center border-r text-sm",
              isActive
                ? "bg-card text-foreground shadow-[inset_0_-2px_0_var(--foreground)]"
                : "text-muted-foreground hover:text-foreground"
            )}
            key={path}
          >
            <button
              aria-selected={isActive}
              className="flex h-full items-center gap-1.5 pr-1 pl-3 outline-none focus-visible:underline"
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
                    className="bg-foreground-2 size-1.5 rounded-full"
                  />
                  <span className="sr-only">(unsaved)</span>
                </>
              ) : null}
            </button>
            <button
              aria-label={`Close ${path}`}
              className="text-muted-foreground hover:bg-hover hover:text-foreground mr-1.5 grid size-5 place-items-center rounded opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[active=true]:opacity-100"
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
