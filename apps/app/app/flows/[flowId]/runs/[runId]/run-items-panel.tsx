"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  cn,
  ExternalLink,
  SegmentedControl,
  X,
} from "@repo/design-system";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { adminUrl, errorText, itemRow, itemTitle } from "./trace-model";
import { RUN_POLL_INTERVAL_MS } from "./use-run-polling";

type ItemsPage = Awaited<ReturnType<typeof apiClient.flows.runs.items.list>>;
type RunItem = ItemsPage["data"][number];
export type ItemFilter = "ALL" | "UNKNOWN" | "FAILED" | "SUCCEEDED";
type DataTab = "input" | "output" | "error";

const PAGE_SIZE = 50;

const FILTERS: { label: string; value: ItemFilter }[] = [
  { label: "All", value: "ALL" },
  { label: "Failed", value: "FAILED" },
  { label: "Succeeded", value: "SUCCEEDED" },
  { label: "Unknown", value: "UNKNOWN" },
];

const ITEM_DOTS: Record<string, string> = {
  FAILED: "bg-wz-red",
  SUCCEEDED: "bg-wz-green",
  UNKNOWN: "bg-wz-amber",
};

const json = (value: unknown) =>
  value === null || value === undefined ? null : JSON.stringify(value, null, 2);

/** What happened to an item, by the step it stopped at. */
const itemNote = (item: RunItem, stepName: string) => {
  const where =
    item.outputHandle && item.outputHandle !== "main"
      ? `${stepName} → ${item.outputHandle}`
      : stepName;
  switch (item.status) {
    case "FAILED":
      return `${stepName} failed`;
    case "UNKNOWN":
      return "Needs a human check";
    case "SUCCEEDED":
      return `Finished at ${where}`;
    default:
      return `Waiting at ${stepName}`;
  }
};

const dataText = (item: RunItem, tab: DataTab) => {
  if (tab === "input") {
    return json(item.input) ?? "No input.";
  }
  if (tab === "output") {
    return json(item.output) ?? "No output. The step did not finish.";
  }
  return errorText(item.error) ?? json(item.error) ?? "No error.";
};

const ItemDetail = ({
  item,
  shopDomain,
}: {
  item: RunItem;
  shopDomain: string;
}) => {
  const [tab, setTab] = useState<DataTab>(
    item.status === "FAILED" ? "error" : "input"
  );
  const link = adminUrl(item, shopDomain);
  const message = errorText(item.error);
  return (
    <div className="border-wz-line-1 flex min-h-0 flex-1 flex-col border-t">
      <div className="flex items-center gap-2 px-3.5 py-2.5">
        <span className="min-w-0 flex-1 truncate font-semibold">
          {itemTitle(item)}
        </span>
        {link ? (
          <a
            className="text-wz-accent-3 inline-flex items-center gap-[5px] text-[12.5px] hover:underline"
            href={link}
            rel="noreferrer"
            target="_blank"
          >
            Open in Shopify
            <ExternalLink className="size-3" />
          </a>
        ) : null}
      </div>
      <div className="px-3.5 pb-2">
        <SegmentedControl
          aria-label="Item data"
          onValueChange={setTab}
          options={[
            { label: "Input", value: "input" },
            { label: "Output", value: "output" },
            { label: "Error", value: "error" },
          ]}
          value={tab}
        />
      </div>
      {item.status === "UNKNOWN" ? (
        <p className="text-wz-amber-3 mx-3.5 mt-0 mb-2 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-amber)_25%,transparent)] bg-[color-mix(in_srgb,var(--wz-amber)_8%,transparent)] px-3 py-2.5 text-[13px]">
          Needs a human check.{" "}
          {message ?? "The call may or may not have reached Shopify."} Check in
          Shopify before running the flow again, or the change may apply twice.
        </p>
      ) : null}
      <pre
        className={cn(
          "bg-wz-inset border-wz-line-2 mx-3.5 mt-0 mb-3.5 min-h-0 flex-1 overflow-auto rounded-[10px] border p-3 font-mono text-xs leading-[1.6] whitespace-pre-wrap",
          tab === "error" && item.status === "FAILED"
            ? "text-wz-red-5"
            : "text-wz-fg-2"
        )}
      >
        {dataText(item, tab)}
      </pre>
    </div>
  );
};

/** The run's items, scoped to a step and a status, with what each one did. */
export function RunItemsPanel({
  counts,
  filter,
  isRunActive,
  onClearStep,
  onFilterChange,
  runId,
  selectedStep,
  shopDomain,
  stepNames,
}: {
  /** Items in each status, for the status tabs. */
  counts: Record<string, number>;
  filter: ItemFilter;
  isRunActive: boolean;
  onClearStep: () => void;
  onFilterChange: (filter: ItemFilter) => void;
  runId: string;
  selectedStep: string | null;
  shopDomain: string;
  stepNames: ReadonlyMap<string, string>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const items = useInfiniteQuery({
    getNextPageParam: (lastPage: ItemsPage) =>
      lastPage.pageInfo.nextCursor ?? undefined,
    initialPageParam: "",
    queryFn: ({ pageParam }): Promise<ItemsPage> =>
      apiClient.flows.runs.items.list({
        limit: PAGE_SIZE,
        runId,
        ...(pageParam ? { cursor: pageParam } : {}),
        ...(selectedStep ? { nodeId: selectedStep } : {}),
        ...(filter === "ALL" ? {} : { status: filter }),
      }),
    queryKey: ["flow-run-items", runId, selectedStep ?? "", filter],
    refetchInterval: isRunActive ? RUN_POLL_INTERVAL_MS : false,
  });
  const rows = items.data?.pages.flatMap((page) => page.data) ?? [];
  const selected = rows.find(({ id }) => id === selectedId);
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  const countOf = (value: ItemFilter) =>
    value === "ALL" ? total : (counts[value] ?? 0);
  const nameOf = (nodeId: string) => stepNames.get(nodeId) ?? nodeId;

  return (
    <aside
      aria-label="Items"
      className="border-wz-line-1 flex min-h-0 w-[400px] flex-none flex-col border-l max-lg:h-[85dvh] max-lg:w-full max-lg:border-t max-lg:border-l-0"
      data-testid="run-items-panel"
    >
      <div className="flex flex-col gap-2.5 px-3.5 pt-3.5 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="font-semibold">Items</span>
          <span className="text-wz-fg-4 text-xs">
            {isRunActive
              ? "Updating live"
              : `${countOf(filter).toLocaleString("en-US")} shown`}
          </span>
          <span className="flex-1" />
          {selectedStep ? (
            <Button
              aria-label={`Show items of every step, not only ${nameOf(selectedStep)}`}
              className="h-6 gap-1 rounded-full px-2 text-xs"
              onClick={onClearStep}
              variant="secondary"
            >
              Step: {nameOf(selectedStep)}
              <X className="size-3" />
            </Button>
          ) : null}
        </div>
        <SegmentedControl
          aria-label="Item status"
          onValueChange={(next) => {
            setSelectedId(null);
            onFilterChange(next);
          }}
          options={FILTERS.map((option) => ({
            count: countOf(option.value).toLocaleString("en-US"),
            label: option.label,
            value: option.value,
          }))}
          value={filter}
        />
      </div>
      <div className="border-wz-line-1 max-h-[46%] flex-[0_1_auto] overflow-auto border-t">
        {items.isPending ? (
          <p
            className="text-wz-fg-4 m-0 px-3.5 py-[18px] text-[13px]"
            role="status"
          >
            Loading items…
          </p>
        ) : null}
        {items.isError ? (
          <div className="flex flex-col items-start gap-2 px-3.5 py-[18px] text-[13px]">
            <span className="text-wz-red-3">
              {getApiErrorMessage(items.error, "Couldn't load the items.")}
            </span>
            <Button
              onClick={() => items.refetch()}
              size="sm"
              variant="secondary"
            >
              Try again
            </Button>
          </div>
        ) : null}
        {items.isSuccess && rows.length === 0 ? (
          <p className="text-wz-fg-4 m-0 px-3.5 py-[18px] text-[13px]">
            No items to show.
          </p>
        ) : null}
        <ul className="m-0 list-none p-0">
          {rows.map((item) => {
            const row = itemRow(item);
            const active = selected?.id === item.id;
            return (
              <li key={item.id}>
                <button
                  aria-pressed={active}
                  className={cn(
                    "hover:bg-wz-subtle text-wz-fg flex w-full items-center gap-2.5 border-0 px-3.5 py-2.5 text-left",
                    active
                      ? "bg-wz-surface hover:bg-wz-surface"
                      : "bg-transparent"
                  )}
                  onClick={() => setSelectedId(item.id)}
                  type="button"
                >
                  <span
                    className={cn(
                      "size-[7px] flex-none rounded-full",
                      ITEM_DOTS[item.status] ?? "bg-wz-accent"
                    )}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">
                      {itemTitle(item)}
                    </span>
                    <span className="text-wz-fg-4 truncate text-xs">
                      {itemNote(item, nameOf(item.nodeId))}
                    </span>
                  </span>
                  {row === null || itemTitle(item) === `Row ${row}` ? null : (
                    <span className="text-wz-fg-3 text-[12.5px] tabular-nums">
                      Row {row}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {items.hasNextPage ? (
          <Button
            className="m-2"
            disabled={items.isFetchingNextPage}
            onClick={() => items.fetchNextPage()}
            size="sm"
            variant="secondary"
          >
            {items.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        ) : null}
      </div>
      {selected ? (
        <ItemDetail item={selected} key={selected.id} shopDomain={shopDomain} />
      ) : (
        <p className="border-wz-line-1 text-wz-fg-4 m-0 border-t px-3.5 py-[18px] text-[13px]">
          Select an item to see its input, output and error.
        </p>
      )}
    </aside>
  );
}
