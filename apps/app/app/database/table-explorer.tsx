"use client";

import {
  Button,
  ChevronRight,
  cn,
  Eye,
  FileSpreadsheet,
  Input,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  Search,
} from "@repo/design-system";
import { useState } from "react";
import type { DatabaseTable } from "./sql-model";

type Preview = (table: DatabaseTable) => void;

function TableEntry({
  table,
  onPreview,
  busy,
  selected,
}: {
  table: DatabaseTable;
  onPreview: Preview;
  busy: boolean;
  selected: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <li>
      <div
        className={cn(
          "hover:bg-wz-hover flex items-center rounded-[6px]",
          selected && "bg-wz-active"
        )}
      >
        <Button
          aria-expanded={expanded}
          aria-label={`Columns of ${table.name}`}
          onClick={() => setExpanded(!expanded)}
          size="icon-xs"
          variant="ghost"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn(
              "size-3.5 transition-transform",
              expanded && "rotate-90"
            )}
          />
        </Button>
        <button
          aria-label={`Preview ${table.schema}.${table.name}`}
          className="focus-visible:outline-wz-accent flex min-w-0 flex-1 items-center gap-2 rounded-[6px] border-0 bg-transparent py-1.5 pr-2 text-left text-[13px] disabled:opacity-60 max-xl:py-2.5"
          disabled={busy}
          onClick={() => onPreview(table)}
          title={`${table.kind} · ${table.schema}.${table.name} · Preview 100 rows`}
          type="button"
        >
          {table.kind === "Table" ? (
            <FileSpreadsheet
              aria-hidden="true"
              className="text-wz-fg-4 size-3.5 flex-none"
            />
          ) : (
            <Eye
              aria-hidden="true"
              className="text-wz-fg-4 size-3.5 flex-none"
            />
          )}
          <span className="truncate">{table.name}</span>
        </button>
      </div>
      {expanded ? (
        <ul className="border-wz-line-2 my-1 ml-4 list-none border-l pl-3">
          {table.columns.map((column) => (
            <li
              className="flex items-center gap-1.5 py-1 pr-2 text-[12px]"
              key={column.name}
            >
              {column.keyPosition ? (
                <KeyRound
                  aria-label="Primary key"
                  className="text-wz-accent-2 size-3 flex-none"
                />
              ) : null}
              <span className="min-w-0 truncate" title={column.name}>
                {column.name}
              </span>
              <span
                className="text-wz-fg-4 ml-auto max-w-[50%] truncate font-mono text-[11px]"
                title={column.type}
              >
                {column.type}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function TableExplorer({
  tables,
  busy,
  loading,
  error,
  onPreview,
  onRefresh,
  selected,
  truncated,
}: {
  tables: DatabaseTable[];
  busy: boolean;
  loading: boolean;
  error: string | null;
  onPreview: Preview;
  onRefresh: () => void;
  selected: DatabaseTable | null;
  truncated: boolean;
}) {
  const [filter, setFilter] = useState("");
  const needle = filter.trim().toLowerCase();
  const matches = tables.filter((table) =>
    `${table.schema}.${table.name}`.toLowerCase().includes(needle)
  );
  const groups = new Map<string, DatabaseTable[]>();
  for (const table of matches) {
    const group = groups.get(table.schema) ?? [];
    group.push(table);
    groups.set(table.schema, group);
  }
  return (
    <aside
      aria-label="Table explorer"
      className="bg-wz-inset flex h-full min-h-0 min-w-0 flex-col"
    >
      <div className="flex h-12 flex-none items-center gap-2 px-3">
        <h2 className="m-0 text-[13px] font-semibold">Tables &amp; views</h2>
        <span className="text-wz-fg-4 text-[12px] tabular-nums">
          {matches.length}
        </span>
        <Button
          aria-label="Refresh tables"
          className="ml-auto"
          disabled={loading}
          onClick={onRefresh}
          size="icon-sm"
          variant="ghost"
        >
          {loading ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          ) : (
            <RefreshCw aria-hidden="true" />
          )}
        </Button>
      </div>
      <div className="relative mx-3 mb-2">
        <Search
          aria-hidden="true"
          className="text-wz-fg-4 pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
        />
        <Input
          aria-label="Filter tables"
          className="h-8 pl-8 text-[13px] max-xl:pl-9"
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter tables…"
          type="search"
          value={filter}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 pb-4">
        {error ? (
          <p
            className="text-wz-red-3 mx-1 my-2 text-[13px] break-words"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        {loading || error || matches.length ? null : (
          <p className="text-wz-fg-4 mx-1 my-2 text-[13px]">
            {needle ? "No matching tables." : "No accessible tables or views."}
          </p>
        )}
        {Array.from(groups, ([schema, entries]) => (
          <details className="group/schema" key={schema} open>
            <summary className="text-wz-fg-3 flex cursor-pointer list-none items-center gap-1.5 px-1 py-2 text-[12px] font-medium">
              <ChevronRight
                aria-hidden="true"
                className="size-3.5 shrink-0 group-open/schema:rotate-90"
              />
              <span className="truncate">{schema}</span>
              <span className="text-wz-fg-4">{entries.length}</span>
            </summary>
            <ul className="m-0 list-none p-0">
              {entries.map((table) => (
                <TableEntry
                  busy={busy}
                  key={table.name}
                  onPreview={onPreview}
                  selected={
                    selected?.schema === schema && selected.name === table.name
                  }
                  table={table}
                />
              ))}
            </ul>
          </details>
        ))}
        {truncated ? (
          <p className="text-wz-fg-3 mx-1 text-[12px]">
            Only part of the catalog fits. Query the catalog to see more.
          </p>
        ) : null}
      </div>
    </aside>
  );
}
