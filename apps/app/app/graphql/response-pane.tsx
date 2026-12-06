"use client";

import { ResponseEditor, useGraphiQL } from "@graphiql/react";
import { Button, Check, Copy, cn, toast } from "@repo/design-system";
import { useState } from "react";
import type { ExecutionOutcome } from "./use-console-fetcher";

export type TabOutcome = ExecutionOutcome & {
  /** Whether the run asked Shopify for each field's cost. */
  costDebug: boolean;
};

interface CostRow {
  defined: number;
  path: string;
  total: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/** Shopify's per-field costs, from a run with the cost debug header. */
const costRows = (outcome: TabOutcome | undefined): CostRow[] => {
  if (outcome?.kind !== "response") {
    return [];
  }
  const fields: unknown[] = outcome.result.cost?.fields ?? [];
  return fields.flatMap((field) => {
    if (!(isRecord(field) && Array.isArray(field.path))) {
      return [];
    }
    return [
      {
        defined: Number(field.definedCost ?? 0),
        path: field.path.join("."),
        total: Number(field.requestedTotalCost ?? 0),
      },
    ];
  });
};

type Tone = "default" | "good" | "bad" | "dim";
const TONES: Record<Tone, string> = {
  bad: "text-wz-red-2",
  default: "text-wz-fg-2",
  dim: "text-wz-fg-6",
  good: "text-wz-green-2",
};

const Stat = ({
  label,
  tone = "default",
  value,
}: {
  label: string;
  tone?: Tone;
  value: string | number;
}) => (
  <span className="inline-flex max-w-full min-w-0 items-center gap-[5px] whitespace-nowrap">
    {label}
    <span className={cn("min-w-0 truncate font-mono", TONES[tone])}>
      {value}
    </span>
  </span>
);

function StatusBar({
  apiVersion,
  outcome,
  running,
  shopDomain,
}: {
  apiVersion: string;
  outcome: TabOutcome | undefined;
  running: boolean;
  shopDomain: string;
}) {
  let stats = (
    <>
      <Stat label="Ready ·" value={shopDomain} />
      <Stat label="API" value={apiVersion} />
    </>
  );
  if (running) {
    stats = <Stat label="Running against" value={shopDomain} />;
  } else if (outcome?.kind === "refused") {
    stats = (
      <span className={outcome.canceled ? "text-wz-fg-3" : "text-wz-red-2"}>
        Not sent to Shopify: {outcome.message}
      </span>
    );
  } else if (outcome?.kind === "response") {
    const {
      cost,
      graphqlErrorCount,
      httpStatus,
      shopifyRequestId,
      userErrorCount,
    } = outcome.result;
    const throttle = cost?.throttleStatus;
    stats = (
      <>
        <Stat
          label="HTTP"
          tone={httpStatus >= 200 && httpStatus < 300 ? "good" : "bad"}
          value={httpStatus}
        />
        <Stat
          label="GraphQL errors"
          tone={graphqlErrorCount ? "bad" : "default"}
          value={graphqlErrorCount}
        />
        <Stat
          label="User errors"
          tone={userErrorCount ? "bad" : "default"}
          value={userErrorCount}
        />
        {cost?.requestedQueryCost === undefined ? null : (
          <Stat
            label="Cost"
            value={`${cost.requestedQueryCost} req · ${cost.actualQueryCost ?? "—"} actual`}
          />
        )}
        {throttle ? (
          <Stat
            label="Throttle"
            value={`${throttle.currentlyAvailable.toLocaleString("en-US")} / ${throttle.maximumAvailable.toLocaleString("en-US")} · +${throttle.restoreRate}/s`}
          />
        ) : null}
        <Stat label="Time" value={`${outcome.durationMs} ms`} />
        {shopifyRequestId ? (
          <Stat label="Request" tone="dim" value={shopifyRequestId} />
        ) : null}
      </>
    );
  }
  return (
    <div
      className="border-wz-line-1 text-wz-fg-4 flex min-w-0 flex-none flex-wrap gap-x-3.5 gap-y-1 border-t px-3.5 py-2 text-[12px]"
      data-testid="response-status-bar"
      role="status"
    >
      {stats}
    </div>
  );
}

function CostTable({ rows }: { rows: CostRow[] }) {
  const max = Math.max(1, ...rows.map((row) => row.total));
  return (
    <div className="flex flex-col gap-3 font-sans">
      <span className="text-wz-fg-3 text-[13px]">
        What each field asked for on the last run. Totals include children.
      </span>
      <div className="flex flex-col">
        <div className="text-wz-fg-4 flex gap-2 pb-1.5 text-[12px]">
          <span className="flex-1">Field</span>
          <span className="w-[52px] text-right">Defined</span>
          <span className="w-[52px] text-right">Total</span>
        </div>
        {rows.map((row) => (
          <div
            className="border-wz-line-1 flex flex-col gap-1 border-t py-[7px]"
            key={row.path}
          >
            <div className="flex gap-2 font-mono text-[12px]">
              <span className="text-wz-fg min-w-0 flex-1 truncate">
                {row.path}
              </span>
              <span className="text-wz-fg-3 w-[52px] text-right">
                {row.defined}
              </span>
              <span className="text-wz-fg w-[52px] text-right">
                {row.total}
              </span>
            </div>
            <span className="bg-wz-line-1 h-[3px] overflow-hidden rounded-[2px]">
              <span
                className="bg-wz-accent block h-full rounded-[2px]"
                style={{ width: `${Math.round((row.total / max) * 100)}%` }}
              />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The right column: the response or its costs, then the run's numbers. */
export function ResponsePane({
  apiVersion,
  costDebug,
  flash,
  onCostDebugChange,
  onRun,
  operationKind,
  outcome,
  shopDomain,
}: {
  apiVersion: string;
  costDebug: boolean;
  /** Lights the response for a moment after a run. */
  flash: boolean;
  onCostDebugChange: (next: boolean) => void;
  onRun: () => void;
  operationKind: string;
  outcome: TabOutcome | undefined;
  shopDomain: string;
}) {
  const [tab, setTab] = useState<"response" | "cost">(
    costDebug ? "cost" : "response"
  );
  const [copied, setCopied] = useState(false);
  const running = useGraphiQL((state) => state.isFetching);
  const responseEditor = useGraphiQL((state) => state.responseEditor);
  const response = useGraphiQL(
    (state) => state.tabs[state.activeTabIndex]?.response ?? ""
  );
  const shown = costDebug ? tab : "response";
  const rows = costRows(outcome);
  const tabs: readonly ("response" | "cost")[] = costDebug
    ? ["response", "cost"]
    : ["response"];
  const index = tabs.indexOf(shown);

  return (
    <section
      aria-label="Response"
      className="border-wz-line-1 bg-wz-inset flex min-w-0 flex-[0_0_340px] flex-col border-l"
    >
      <div className="border-wz-line-1 flex h-10 flex-none items-stretch gap-0.5 border-b px-2">
        <div
          aria-label="Result"
          className="border-wz-border bg-wz-inset relative inline-grid auto-cols-fr grid-flow-col self-center rounded-[10px] border p-[3px]"
          role="tablist"
        >
          <span
            aria-hidden="true"
            className="wz-thumb bg-wz-thumb absolute top-[3px] bottom-[3px] left-[3px] rounded-[7px] shadow-[inset_0_0_0_1px_var(--wz-thumb-ring)]"
            style={{
              transform: `translateX(${index * 100}%)`,
              width: `calc((100% - 6px) / ${tabs.length})`,
            }}
          />
          {tabs.map((id) => (
            <button
              aria-selected={shown === id}
              className={cn(
                "relative h-[26px] rounded-[7px] border-0 bg-transparent px-3 text-[13px] outline-none",
                shown === id
                  ? "text-wz-fg font-medium"
                  : "text-wz-fg-4 hover:text-wz-fg"
              )}
              key={id}
              onClick={() => setTab(id)}
              role="tab"
              type="button"
            >
              {id === "response" ? "Response" : "Cost"}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <button
          aria-checked={costDebug}
          className="text-wz-fg-3 hover:bg-wz-active hover:text-wz-fg focus-visible:ring-wz-accent inline-flex h-7 items-center gap-2 self-center rounded-[7px] border-0 bg-transparent px-2 text-[12px] outline-none focus-visible:ring-2"
          onClick={() => {
            const next = !costDebug;
            onCostDebugChange(next);
            setTab(next ? "cost" : "response");
          }}
          role="switch"
          type="button"
        >
          <span
            className={cn(
              "h-4 w-7 rounded-full p-0.5 transition-colors",
              costDebug ? "bg-wz-accent" : "bg-wz-border-3"
            )}
          >
            <span
              className={cn(
                "block size-3 rounded-full bg-white transition-transform",
                costDebug && "translate-x-3"
              )}
            />
          </span>
          Detailed cost
        </button>
        <button
          aria-label="Copy response"
          className="text-wz-fg-3 hover:bg-wz-active hover:text-wz-fg focus-visible:ring-wz-accent grid size-7 place-items-center self-center rounded-[7px] border-0 bg-transparent outline-none focus-visible:ring-2 disabled:opacity-40"
          disabled={!response}
          onClick={() => {
            navigator.clipboard
              .writeText(responseEditor?.getValue() ?? response)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
              .catch(() => toast.error("Couldn't copy the response"));
          }}
          type="button"
        >
          <span className="wz-swap" key={String(copied)}>
            {copied ? (
              <Check aria-hidden="true" className="text-wz-green-2 size-4" />
            ) : (
              <Copy aria-hidden="true" className="size-4" />
            )}
          </span>
        </button>
      </div>
      <div className={cn("relative min-h-0 flex-1", flash && "wz-flash")}>
        <div
          className={cn(
            "graphql-response absolute inset-0",
            (shown !== "response" || !response) && "invisible"
          )}
        >
          <ResponseEditor />
        </div>
        {shown === "response" && !response ? (
          <div className="text-wz-fg-4 absolute inset-0 grid place-items-center px-4 text-center">
            Run the {operationKind} to see its response.
          </div>
        ) : null}
        {shown === "cost" ? (
          <div className="absolute inset-0 overflow-auto px-4 pt-3.5 pb-6">
            {outcome?.costDebug && rows.length ? (
              <CostTable rows={rows} />
            ) : (
              <div className="text-wz-fg-4 flex h-full flex-col items-center justify-center gap-3 text-center">
                Run again to see what each field costs.
                <Button
                  className="h-[30px] px-3"
                  disabled={running}
                  onClick={onRun}
                  variant="secondary"
                >
                  Run again
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </div>
      <StatusBar
        apiVersion={apiVersion}
        outcome={outcome}
        running={running}
        shopDomain={shopDomain}
      />
    </section>
  );
}
