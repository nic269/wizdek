"use client";

import { useGraphiQL, useOperationsEditorState } from "@graphiql/react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  cn,
  Search,
  Star,
  X,
} from "@repo/design-system";
import {
  type GraphQLArgument,
  type GraphQLField,
  type GraphQLInputField,
  type GraphQLNamedType,
  type GraphQLSchema,
  getNamedType,
  isEnumType,
  isInputObjectType,
  isInterfaceType,
  isObjectType,
  isUnionType,
} from "graphql";
import { type ReactNode, useMemo, useState } from "react";
import type { HistoryEntry } from "./console-history";
import {
  type ExplorerField,
  explorerFields,
  readSelection,
  toggleField,
} from "./explorer-tree";
import { operationOf } from "./operation-kind";

export type PanelId = "docs" | "explorer" | "history";

export const PANEL_TITLES: Record<PanelId, string> = {
  docs: "Docs",
  explorer: "Explorer",
  history: "History",
};

const MONO = "font-mono text-[12.5px]";
const LINK =
  "border-0 bg-transparent p-0 font-[inherit] text-[length:inherit] hover:underline focus-visible:underline outline-none cursor-pointer";

/** The 288px column left of the editor: a title, a close button, a view. */
export function ConsolePanel({
  children,
  onClose,
  panel,
}: {
  children: ReactNode;
  onClose: () => void;
  panel: PanelId;
}) {
  const title = PANEL_TITLES[panel];
  return (
    <section
      aria-label={title}
      className="border-wz-line-1 bg-wz-inset flex w-72 flex-none flex-col border-r"
    >
      <div className="border-wz-line-1 flex h-10 flex-none items-center gap-2 border-b pr-1.5 pl-3.5">
        <span className="flex-1 text-[13px] font-semibold">{title}</span>
        <button
          aria-label={`Close ${title}`}
          className="text-wz-fg-3 hover:bg-wz-active hover:text-wz-fg focus-visible:ring-wz-accent grid size-7 place-items-center rounded-[7px] border-0 bg-transparent outline-none focus-visible:ring-2"
          onClick={onClose}
          type="button"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
      {children}
    </section>
  );
}

type DocStep =
  | { kind: "type"; name: string }
  | { field: string; kind: "field"; type: string };

const typeText = (field: { type: unknown }) => String(field.type);

const fieldsOf = (
  type: GraphQLNamedType
): (GraphQLField<unknown, unknown> | GraphQLInputField)[] =>
  isObjectType(type) || isInterfaceType(type) || isInputObjectType(type)
    ? Object.values(type.getFields())
    : [];

const argsText = (field: GraphQLField<unknown, unknown> | GraphQLInputField) =>
  "args" in field && field.args.length
    ? `(${field.args.map((argument) => argument.name).join(", ")})`
    : "";

function DocsView({ schema }: { schema: GraphQLSchema | null }) {
  const [path, setPath] = useState<DocStep[]>([]);
  const [search, setSearch] = useState("");
  const top = path.at(-1);
  const push = (step: DocStep) => {
    setPath((current) => [...current, step]);
    setSearch("");
  };
  const openType = (name: string) => {
    if (schema?.getType(name)) {
      push({ kind: "type", name });
    }
  };
  let scope = "the schema";
  if (top) {
    scope = top.kind === "type" ? top.name : top.type;
  }
  const needle = search.trim().toLowerCase();
  const trail = [
    "Schema",
    ...path.map((step) => (step.kind === "type" ? step.name : step.field)),
  ];

  let body: ReactNode = null;
  if (!schema) {
    body = (
      <span className="text-wz-fg-4 text-[12px]">Loading the schema…</span>
    );
  } else if (!top) {
    const roots = [
      ["query", schema.getQueryType()?.name],
      ["mutation", schema.getMutationType()?.name],
    ].filter((root): root is [string, string] => Boolean(root[1]));
    body = (
      <div className="flex flex-col gap-1.5">
        <span className="text-wz-fg-4 text-[12px]">Root types</span>
        {roots.map(([label, name]) => (
          <div className={MONO} key={label}>
            <span className="text-wz-accent-2">{label}</span>
            <span className="text-wz-fg-4">: </span>
            <button
              className={cn(LINK, "text-wz-cyan-2")}
              onClick={() => openType(name)}
              type="button"
            >
              {name}
            </button>
          </div>
        ))}
      </div>
    );
  } else if (top.kind === "type") {
    body = (
      <TypeDocs
        needle={needle}
        onField={(field) => push({ field, kind: "field", type: top.name })}
        onType={openType}
        schema={schema}
        typeName={top.name}
      />
    );
  } else {
    body = (
      <FieldDocs
        field={top.field}
        onType={openType}
        schema={schema}
        typeName={top.type}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-auto px-3.5 pt-3 pb-5">
      <label className="border-wz-border bg-wz-panel text-wz-fg-4 focus-within:border-wz-accent flex h-8 items-center gap-2 rounded-[8px] border px-2.5">
        <Search aria-hidden="true" className="size-3.5 flex-none" />
        <input
          aria-label="Search the schema"
          className="text-wz-fg min-w-0 flex-1 border-0 bg-transparent text-[13px] outline-0"
          onChange={(event) => {
            const { value } = event.target;
            setSearch(value);
            // Searching from a field searches the type it belongs to.
            if (top?.kind === "field") {
              setPath((current) => current.slice(0, -1));
            } else if (!top && schema?.getQueryType()) {
              setPath([
                { kind: "type", name: schema.getQueryType()?.name ?? "" },
              ]);
            }
          }}
          placeholder={`Search ${scope}…`}
          value={search}
        />
      </label>
      <nav
        aria-label="Schema path"
        className="flex flex-wrap items-center gap-1 text-[12px]"
      >
        {trail.map((label, index) => {
          const last = index === path.length;
          return (
            <span
              className="flex items-center gap-1"
              key={trail.slice(0, index + 1).join("/")}
            >
              {last ? (
                <span className="text-wz-fg px-1 font-medium">{label}</span>
              ) : (
                <>
                  <button
                    className="text-wz-accent-2 hover:bg-wz-active h-[22px] rounded-[5px] border-0 bg-transparent px-1 text-[12px]"
                    onClick={() => {
                      setPath((current) => current.slice(0, index));
                      setSearch("");
                    }}
                    type="button"
                  >
                    {label}
                  </button>
                  <span className="text-wz-faint">›</span>
                </>
              )}
            </span>
          );
        })}
      </nav>
      {body}
    </div>
  );
}

function TypeDocs({
  needle,
  onField,
  onType,
  schema,
  typeName,
}: {
  needle: string;
  onField: (field: string) => void;
  onType: (name: string) => void;
  schema: GraphQLSchema;
  typeName: string;
}) {
  const type = schema.getType(typeName);
  if (!type) {
    return null;
  }
  const fields = fieldsOf(type).filter(
    (field) => !needle || field.name.toLowerCase().includes(needle)
  );
  let others: { label: string; names: string[] } | null = null;
  if (isEnumType(type)) {
    others = {
      label: "Values",
      names: type.getValues().map((value) => value.name),
    };
  } else if (isUnionType(type)) {
    others = {
      label: "Possible types",
      names: type.getTypes().map((member) => member.name),
    };
  }
  const visible = others
    ? others.names.filter(
        (name) => !needle || name.toLowerCase().includes(needle)
      )
    : [];
  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-wz-cyan-2 font-mono text-[15px]">
          {type.name}
        </span>
        {type.description ? (
          <span className="text-wz-fg-3 text-[13px]">{type.description}</span>
        ) : null}
      </div>
      {others ? (
        <div className="flex flex-col gap-0.5">
          <span className="text-wz-fg-4 pb-1 text-[12px]">{others.label}</span>
          {visible.map((name) => (
            <div
              className={cn(
                MONO,
                "border-wz-raised border-t py-[5px] leading-normal"
              )}
              key={name}
            >
              {isUnionType(type) ? (
                <button
                  className={cn(LINK, "text-wz-cyan-2")}
                  onClick={() => onType(name)}
                  type="button"
                >
                  {name}
                </button>
              ) : (
                <span className="text-wz-fg-2">{name}</span>
              )}
            </div>
          ))}
        </div>
      ) : null}
      {fieldsOf(type).length ? (
        <div className="flex flex-col gap-0.5">
          <span className="text-wz-fg-4 pb-1 text-[12px]">Fields</span>
          {fields.map((field) => {
            const named = getNamedType(field.type).name;
            return (
              <div
                className={cn(
                  MONO,
                  "border-wz-raised border-t py-[5px] leading-normal"
                )}
                key={field.name}
              >
                <button
                  className={cn(LINK, "text-wz-accent-2")}
                  onClick={() => onField(field.name)}
                  type="button"
                >
                  {field.name}
                </button>
                <span className="text-wz-fg-4">{argsText(field)}: </span>
                <button
                  className={cn(LINK, "text-wz-cyan-2")}
                  onClick={() => onType(named)}
                  type="button"
                >
                  {typeText(field)}
                </button>
              </div>
            );
          })}
          {fields.length === 0 ? (
            <span className="text-wz-fg-4 text-[12px]">No fields match.</span>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function FieldDocs({
  field: fieldName,
  onType,
  schema,
  typeName,
}: {
  field: string;
  onType: (name: string) => void;
  schema: GraphQLSchema;
  typeName: string;
}) {
  const type = schema.getType(typeName);
  const field = type
    ? fieldsOf(type).find((item) => item.name === fieldName)
    : undefined;
  if (!field) {
    return null;
  }
  const args: readonly GraphQLArgument[] = "args" in field ? field.args : [];
  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-wz-accent-2 font-mono text-[15px]">
          {field.name}
        </span>
        {field.description ? (
          <span className="text-wz-fg-3 text-[13px]">{field.description}</span>
        ) : null}
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-wz-fg-4 text-[12px]">Type</span>
        <button
          className={cn(LINK, MONO, "text-wz-cyan-2 self-start")}
          onClick={() => onType(getNamedType(field.type).name)}
          type="button"
        >
          {typeText(field)}
        </button>
      </div>
      {args.length ? (
        <div className="flex flex-col gap-0.5">
          <span className="text-wz-fg-4 pb-1 text-[12px]">Arguments</span>
          {args.map((argument) => (
            <div
              className={cn(MONO, "border-wz-raised border-t py-[5px]")}
              key={argument.name}
            >
              <span className="text-wz-amber-2">{argument.name}</span>
              <span className="text-wz-fg-4">: </span>
              <button
                className={cn(LINK, "text-wz-cyan-2")}
                onClick={() => onType(getNamedType(argument.type).name)}
                type="button"
              >
                {typeText(argument)}
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}

export function DocsPanel() {
  const schema = useGraphiQL((state) => state.schema);
  return <DocsView schema={schema ?? null} />;
}

const TREE_ROW =
  "hover:bg-wz-active focus-visible:ring-wz-accent flex h-[26px] w-full items-center rounded-[6px] border-0 bg-transparent pr-2 text-left font-[inherit] text-[length:inherit] outline-none focus-visible:ring-2";

/** A leaf is a checkbox that selects the field; an object opens its fields. */
function ExplorerRow({
  depth,
  expanded,
  field,
  onToggle,
  selected,
}: {
  depth: number;
  expanded: boolean;
  field: ExplorerField;
  onToggle: () => void;
  selected: boolean;
}) {
  const pad = { paddingLeft: `${8 + depth * 14}px` };
  if (field.leaf) {
    return (
      // biome-ignore lint/a11y/useSemanticElements: A tree row drawn as the board's check box; it stays a button for the row's hover and focus.
      <button
        aria-checked={selected}
        className={cn(TREE_ROW, "gap-2")}
        onClick={onToggle}
        role="checkbox"
        style={pad}
        type="button"
      >
        <span
          className={cn(
            "grid size-3.5 flex-none place-items-center rounded-[4px]",
            selected
              ? "bg-wz-accent text-white"
              : "shadow-[inset_0_0_0_1.5px_var(--wz-faint)]"
          )}
        >
          {selected ? (
            <Check aria-hidden="true" className="size-2.5 stroke-[3]" />
          ) : null}
        </span>
        <span className={selected ? "text-wz-fg" : "text-wz-fg-4"}>
          {field.name}
        </span>
      </button>
    );
  }
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <button
      aria-expanded={expanded}
      className={cn(TREE_ROW, "gap-1.5")}
      onClick={onToggle}
      style={pad}
      type="button"
    >
      <Chevron aria-hidden="true" className="text-wz-fg-4 size-3.5 flex-none" />
      <span className={selected ? "text-wz-accent-3" : "text-wz-fg-3"}>
        {field.name}
      </span>
      <span className="text-wz-fg-6 truncate">{field.args}</span>
    </button>
  );
}

/** The operation's fields as a tree: open objects, tick leaves to select them. */
export function ExplorerPanel() {
  const schema = useGraphiQL((state) => state.schema) ?? null;
  const operationName = useGraphiQL((state) => state.operationName) ?? null;
  const [query, setQuery] = useOperationsEditorState();
  const selection = useMemo(
    () => readSelection(query, operationName),
    [query, operationName]
  );
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const kind = selection?.kind ?? operationOf(query, operationName).kind;
  const root =
    kind === "mutation"
      ? (schema?.getMutationType()?.name ?? null)
      : (schema?.getQueryType()?.name ?? null);

  const toggle = (path: string) => {
    const next = toggleField({
      operationName,
      path: path.split("."),
      query,
      schema,
    });
    if (next !== null) {
      setQuery(next);
    }
  };

  const rows: ReactNode[] = [];
  const walk = (typeName: string | null, prefix: string, depth: number) => {
    for (const field of explorerFields(schema, typeName, prefix, selection)) {
      const selected = Boolean(selection?.paths.has(field.path));
      const expanded = !field.leaf && (open[field.path] ?? selected);
      rows.push(
        <ExplorerRow
          depth={depth}
          expanded={expanded}
          field={field}
          key={field.path}
          onToggle={() =>
            field.leaf
              ? toggle(field.path)
              : setOpen((current) => ({ ...current, [field.path]: !expanded }))
          }
          selected={selected}
        />
      );
      if (expanded) {
        walk(field.typeName, field.path, depth + 1);
      }
    }
  };
  if (selection !== null) {
    walk(root, "", 0);
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto px-1.5 pt-2 pb-5 font-mono text-[12.5px]">
      <div className="flex items-center gap-1.5 px-2 pt-1 pb-2">
        <span className="text-wz-accent-2">{kind}</span>
        <span className="text-wz-fg">{selection?.name ?? "Untitled"}</span>
      </div>
      {selection === null ? (
        <p className="text-wz-fg-4 px-2 font-sans text-[12px]">
          Fix the query in the editor to pick fields here.
        </p>
      ) : null}
      {schema ? null : (
        <p className="text-wz-fg-4 px-2 font-sans text-[12px]">
          Loading the schema…
        </p>
      )}
      {rows}
    </div>
  );
}

/** Past runs, favorites first; a click opens the run in a tab. */
export function HistoryPanel({
  entries,
  onOpen,
  onToggleFavorite,
}: {
  entries: readonly HistoryEntry[];
  onOpen: (entry: HistoryEntry) => void;
  onToggleFavorite: (id: string) => void;
}) {
  return (
    <div className="min-h-0 flex-1 overflow-auto p-2">
      {entries.length === 0 ? (
        <p className="text-wz-fg-4 px-2 py-1 text-[12px]">
          Runs appear here. Star the ones to keep.
        </p>
      ) : null}
      {entries.map((entry) => {
        const name =
          entry.operationName ?? operationOf(entry.query).name ?? "Untitled";
        return (
          <div
            className="hover:bg-wz-subtle flex items-center gap-0.5 rounded-[8px]"
            key={entry.id}
          >
            <button
              aria-label={
                entry.favorite ? "Remove from favorites" : "Add to favorites"
              }
              aria-pressed={entry.favorite}
              className={cn(
                "hover:bg-wz-active focus-visible:ring-wz-accent grid size-7 flex-none place-items-center rounded-[6px] border-0 bg-transparent outline-none focus-visible:ring-2",
                entry.favorite ? "text-wz-amber-2" : "text-wz-fg-6"
              )}
              onClick={() => onToggleFavorite(entry.id)}
              type="button"
            >
              <Star
                aria-hidden="true"
                className="size-3.5"
                fill={entry.favorite ? "currentColor" : "none"}
              />
            </button>
            <button
              className="text-wz-fg flex min-w-0 flex-1 flex-col border-0 bg-transparent py-1.5 pr-2 pl-1 text-left outline-none"
              onClick={() => onOpen(entry)}
              type="button"
            >
              <span className="truncate text-[13px]">{name}</span>
              <span className="text-wz-fg-4 truncate font-mono text-[11.5px]">
                {entry.variables.trim()
                  ? compactJson(entry.variables)
                  : "No variables"}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}

const compactJson = (text: string) => {
  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return text.replace(/\s+/g, " ");
  }
};
