"use client";

import {
  Button,
  cn,
  Ellipsis,
  FileCode,
  FilePlus,
  Input,
  PencilLine,
  Trash2,
  toast,
} from "@repo/design-system";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { type FormEvent, useState } from "react";
import { type FunctionEditor, pathProblem } from "./use-function-editor";

type TreeRow =
  | { depth: number; kind: "folder"; name: string; path: string }
  | { depth: number; kind: "file"; name: string; path: string };

interface Folder {
  files: string[];
  folders: Map<string, Folder>;
}

/** Folders first, then files, each level sorted by name. */
export const treeRows = (paths: readonly string[]): TreeRow[] => {
  const root: Folder = { files: [], folders: new Map() };
  for (const path of paths) {
    const segments = path.split("/");
    let folder = root;
    for (const segment of segments.slice(0, -1)) {
      let next = folder.folders.get(segment);
      if (!next) {
        next = { files: [], folders: new Map() };
        folder.folders.set(segment, next);
      }
      folder = next;
    }
    folder.files.push(path);
  }
  const rows: TreeRow[] = [];
  const walk = (folder: Folder, prefix: string, depth: number) => {
    for (const name of [...folder.folders.keys()].sort()) {
      const path = `${prefix}${name}`;
      rows.push({ depth, kind: "folder", name, path });
      walk(folder.folders.get(name) as Folder, `${path}/`, depth + 1);
    }
    for (const path of [...folder.files].sort()) {
      rows.push({
        depth,
        kind: "file",
        name: path.slice(prefix.length),
        path,
      });
    }
  };
  walk(root, "", 0);
  return rows;
};

const PathForm = ({
  initial,
  label,
  onCancel,
  onSubmit,
  validate,
}: {
  initial: string;
  label: string;
  onCancel: () => void;
  onSubmit: (path: string) => void;
  validate: (path: string) => string | undefined;
}) => {
  const [value, setValue] = useState(initial);
  const [problem, setProblem] = useState<string | undefined>();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const path = value.trim();
    const found = validate(path);
    if (found) {
      setProblem(found);
      return;
    }
    onSubmit(path);
  };
  return (
    <form className="space-y-1 px-2 py-1" onSubmit={submit}>
      <Input
        aria-label={label}
        autoFocus
        className="h-7 font-mono text-xs"
        onBlur={() => (value.trim() ? null : onCancel())}
        onChange={(event) => {
          setValue(event.target.value);
          setProblem(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            onCancel();
          }
        }}
        placeholder="lib/helpers.ts"
        value={value}
      />
      {problem ? (
        <p className="text-destructive text-xs leading-snug">{problem}</p>
      ) : null}
    </form>
  );
};

const FileMenu = ({
  onDelete,
  onRename,
  path,
}: {
  onDelete: () => void;
  onRename: () => void;
  path: string;
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          aria-label={`Actions for ${path}`}
          className="text-muted-foreground size-6 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 data-popup-open:opacity-100 max-xl:size-8 [@media(hover:none)]:opacity-100"
          size="icon-sm"
          variant="ghost"
        />
      }
    >
      <Ellipsis className="size-3.5" />
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-36">
      <DropdownMenuItem onClick={onRename}>
        <PencilLine />
        Rename
      </DropdownMenuItem>
      <DropdownMenuItem onClick={onDelete} variant="destructive">
        <Trash2 />
        Delete
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
);

/** The function's files as a tree; editing is offered only to managers. */
export function FileTree({
  canManage,
  editor,
}: {
  canManage: boolean;
  editor: FunctionEditor;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const rows = treeRows(editor.drafts.map((file) => file.path));
  const others = (except: string) =>
    editor.drafts.filter((file) => file.path !== except);

  const remove = (path: string) => {
    const removed = editor.deleteFile(path);
    if (removed) {
      toast(`Deleted ${path}`, {
        action: { label: "Undo", onClick: () => editor.restoreFile(removed) },
        description: "Save to keep the change.",
      });
    }
  };

  return (
    <div className="flex min-h-0 flex-col">
      <div className="border-wz-line-1 text-wz-fg-4 flex h-10 flex-none items-center justify-between border-b pr-2 pl-3.5 text-[12px]">
        Files
        {canManage ? (
          <Button
            aria-label="New file"
            className="size-[26px] rounded-[6px] p-0"
            onClick={() => setIsAdding(true)}
            size="icon-sm"
            title="New file"
            variant="ghost"
          >
            <FilePlus className="size-[15px]" />
          </Button>
        ) : null}
      </div>
      <nav
        aria-label="Function files"
        className="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-1.5 py-2"
      >
        {isAdding ? (
          <PathForm
            initial=""
            label="New file path"
            onCancel={() => setIsAdding(false)}
            onSubmit={(path) => {
              editor.addFile(path);
              setIsAdding(false);
            }}
            validate={(path) => pathProblem(path, editor.drafts)}
          />
        ) : null}
        {rows.map((row) => {
          const indent = { paddingLeft: `${8 + row.depth * 14}px` };
          if (row.kind === "folder") {
            return (
              <div
                className="text-wz-fg-4 flex h-7 items-center truncate text-[13px]"
                key={`folder:${row.path}`}
                style={indent}
              >
                {row.name}/
              </div>
            );
          }
          if (renaming === row.path) {
            return (
              <PathForm
                initial={row.path}
                key={row.path}
                label={`New path for ${row.path}`}
                onCancel={() => setRenaming(null)}
                onSubmit={(path) => {
                  if (path !== row.path) {
                    editor.renameFile(row.path, path);
                  }
                  setRenaming(null);
                }}
                validate={(path) =>
                  path === row.path
                    ? undefined
                    : pathProblem(path, others(row.path))
                }
              />
            );
          }
          const isEntry = row.path === editor.entryPath;
          const isActive = row.path === editor.activePath;
          return (
            <div
              className={cn(
                "group hover:bg-wz-hover text-wz-fg-2 flex h-7 items-center gap-1 rounded-[6px] pr-1 text-[13px] max-xl:h-10",
                isActive && "bg-wz-active text-wz-fg"
              )}
              key={row.path}
              style={indent}
            >
              <button
                aria-current={isActive ? "true" : undefined}
                className="flex min-w-0 flex-1 items-center gap-[7px] self-stretch text-left outline-none focus-visible:underline"
                data-testid={`file-${row.path}`}
                onClick={() => editor.open(row.path)}
                type="button"
              >
                <FileCode className="text-wz-fg-4 size-3.5 shrink-0" />
                <span className="truncate">{row.name}</span>
                {editor.dirtyPaths.has(row.path) ? (
                  <>
                    <span
                      aria-hidden="true"
                      className="bg-wz-amber size-1.5 shrink-0 rounded-full"
                    />
                    <span className="sr-only">(unsaved)</span>
                  </>
                ) : null}
              </button>
              {isEntry ? (
                <span
                  className="text-wz-fg-4 border-wz-border rounded-[4px] border px-1 text-[10px]"
                  title="The runtime starts from this file"
                >
                  entry
                </span>
              ) : null}
              {canManage && !isEntry ? (
                <FileMenu
                  onDelete={() => remove(row.path)}
                  onRename={() => setRenaming(row.path)}
                  path={row.path}
                />
              ) : null}
            </div>
          );
        })}
      </nav>
    </div>
  );
}
