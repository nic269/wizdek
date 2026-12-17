"use client";

import {
  Button,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CopyAction,
  LoaderCircle,
  SquareCode,
  TriangleAlert,
} from "@repo/design-system";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/design-system/components/ui/dialog";
import { useState } from "react";
import { type DatabaseTable, resultSummary, type SqlResult } from "./sql-model";

const PAGE_SIZE = 50;
interface Cell {
  name: string;
  value: string;
}

function ResultGrid({
  result,
  table,
}: {
  result: SqlResult;
  table: DatabaseTable | null;
}) {
  const [page, setPage] = useState(0);
  const [cell, setCell] = useState<Cell | null>(null);
  const start = page * PAGE_SIZE;
  const { rows, fields } = result;
  const columns = fields.map((field, index) => {
    const column = table?.columns[index];
    return {
      name: field.name,
      index,
      info: column?.name === field.name ? column : null,
    };
  });
  const visible = rows
    .slice(start, start + PAGE_SIZE)
    .map((values, i) => ({ number: start + i + 1, values }));
  return (
    <>
      <div className="min-h-0 flex-1 overflow-auto" key={page}>
        <table
          aria-label="Query results"
          className="w-full border-separate border-spacing-0 text-left font-mono text-[12px] whitespace-nowrap"
        >
          <thead className="bg-wz-inset sticky top-0 z-10">
            <tr className="[&>th]:border-wz-line-2 [&>th]:border-r [&>th]:border-b [&>th]:px-3 [&>th]:py-2 [&>th]:font-medium">
              <th className="text-wz-fg-4 w-10 text-right" scope="col">
                #
              </th>
              {columns.map((column) => (
                <th key={column.index} scope="col">
                  {column.name}
                  {column.info ? (
                    <span className="text-wz-fg-4 mt-0.5 block text-[11px] font-normal">
                      {column.info.keyPosition ? "[PK] " : ""}
                      {column.info.type}
                    </span>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr
                className="hover:bg-wz-hover [&>td]:border-wz-line-1 [&>td]:border-r [&>td]:border-b"
                key={row.number}
              >
                <td className="text-wz-fg-4 px-3 text-right tabular-nums">
                  {row.number}
                </td>
                {columns.map((column) => {
                  const value = row.values[column.index] ?? null;
                  return (
                    <td className="h-8 p-0" key={column.index}>
                      {value === null ? (
                        <span className="text-wz-fg-4 px-3 italic">NULL</span>
                      ) : (
                        <button
                          className="focus-visible:outline-wz-accent block w-full max-w-[340px] truncate border-0 bg-transparent px-3 py-2 text-left select-text hover:underline focus-visible:-outline-offset-2"
                          onClick={() => setCell({ name: column.name, value })}
                          title="View full value"
                          type="button"
                        >
                          {value === "" ? (
                            <span className="text-wz-fg-4 italic">
                              empty string
                            </span>
                          ) : (
                            value
                          )}
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? (
          <p className="text-wz-fg-4 text-center text-[13px]">
            {result.truncated
              ? "No row fits the result limit."
              : "No rows returned."}
          </p>
        ) : null}
      </div>
      {rows.length > PAGE_SIZE ? (
        <div className="border-wz-line-2 flex flex-none items-center justify-end gap-2 border-t px-3 py-1.5 text-[12px] tabular-nums">
          {start + 1}–{start + visible.length} of {rows.length.toLocaleString()}
          <Button
            aria-label="Previous rows"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
            size="icon-sm"
            variant="ghost"
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            aria-label="Next rows"
            disabled={start + visible.length >= rows.length}
            onClick={() => setPage(page + 1)}
            size="icon-sm"
            variant="ghost"
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      ) : null}
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setCell(null);
          }
        }}
        open={cell !== null}
      >
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle className="truncate font-mono">
              {cell?.name}
            </DialogTitle>
          </DialogHeader>
          <DialogBody>
            <pre className="m-0 text-[13px] break-all whitespace-pre-wrap">
              {cell?.value}
            </pre>
          </DialogBody>
          <DialogFooter>
            <CopyAction
              label="Copy value"
              onCopy={() => navigator.clipboard.writeText(cell?.value ?? "")}
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export type SqlOutput =
  | { status: "idle" }
  | { status: "running" }
  | { status: "error"; message: string }
  | { status: "complete"; result: SqlResult; table: DatabaseTable | null };

function ResultBody({ output }: { output: SqlOutput }) {
  const center =
    "text-wz-fg-4 flex flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-[13px]";
  switch (output.status) {
    case "idle":
      return (
        <div className={center}>
          <SquareCode aria-hidden="true" className="size-5" />
          Choose a table to preview 100 rows or run your own query.
        </div>
      );
    case "running":
      return (
        <div className={center} role="status">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          Running query…
        </div>
      );
    case "error":
      return (
        <div
          className="text-wz-red-3 flex gap-2 overflow-auto p-4 text-[13px]"
          role="alert"
        >
          <TriangleAlert
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span className="font-mono break-words whitespace-pre-wrap">
            {output.message}
          </span>
        </div>
      );
    case "complete":
      return output.result.fields.length ? (
        <ResultGrid result={output.result} table={output.table} />
      ) : (
        <div className={center}>
          <CircleCheck aria-hidden="true" className="text-wz-green-2 size-5" />
          {resultSummary(output.result)}
        </div>
      );
    default:
      return null;
  }
}

export function SqlResults({ output }: { output: SqlOutput }) {
  const result = output.status === "complete" ? output.result : null;
  return (
    <section
      aria-label="SQL output"
      className="border-wz-line-2 flex min-h-0 min-w-0 flex-1 flex-col border-t"
    >
      <div className="border-wz-line-2 flex min-h-10 flex-none flex-wrap items-center gap-x-3 border-b px-3 py-1.5 text-[12px]">
        <h2 className="m-0 text-[13px] font-semibold">Results</h2>
        {result ? (
          <span aria-live="polite" className="text-wz-fg-3 tabular-nums">
            {resultSummary(result)}
          </span>
        ) : null}
        {result ? (
          <span className="text-wz-fg-4 ml-auto tabular-nums">
            {result.elapsedMs.toLocaleString()} ms
          </span>
        ) : null}
      </div>
      {result?.truncated ? (
        <div
          className="bg-wz-inset text-wz-fg-3 px-3 py-2 text-[12px]"
          role="status"
        >
          Output limited to 1,000 rows or 2 MiB. Use a filter or LIMIT and
          OFFSET to inspect more.
        </div>
      ) : null}
      <ResultBody output={output} />
    </section>
  );
}
