"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  cn,
  History,
  PageFrame,
  PageTitle,
  ShellHeader,
  StateCard,
  TriangleAlert,
  usePhone,
  Workflow,
} from "@repo/design-system";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatDuration, formatWhen } from "../../../lib/format";
import { isRunActive } from "../../../lib/queries";
import { FlowSections } from "../flow-sections";
import {
  runItemsLine,
  runProgress,
  runStarter,
  runStatusLine,
  runTone,
  runTriggerName,
} from "./run-labels";

type RunsPage = Awaited<ReturnType<typeof apiClient.flows.runs.list>>;
type RunRow = RunsPage["data"][number];

const PAGE_SIZE = 20;
const REFRESH_INTERVAL_MS = 3000;
// Below 1280px "started by" and duration go; on phones each run is a card.
const COLUMNS =
  "grid-cols-[110px_minmax(0,1.5fr)_minmax(0,1fr)_110px_minmax(0,1fr)_90px_110px] max-xl:grid-cols-[90px_minmax(0,1.5fr)_minmax(0,1fr)_110px_90px]";
const WIDE_ONLY = "max-xl:hidden";
const CARD_META = "max-sm:text-[12px] max-sm:text-wz-fg-4";

/**
 * The shell header of a flow's runs and run trace: breadcrumb and tabs. On a
 * trace the flow's name leads back to its runs, which is where a phone's back
 * button goes.
 */
export const RunsHeader = ({
  flowId,
  flowName,
  run,
}: {
  flowId: string;
  flowName: string;
  /** The run being traced, as its title. */
  run?: string | undefined;
}) => (
  <ShellHeader
    crumbs={
      run
        ? [
            { label: "Automation" },
            { href: "/flows", label: "Flows" },
            { href: `/flows/${flowId}/runs`, label: flowName },
            { label: run },
          ]
        : [
            { label: "Automation" },
            { href: "/flows", label: "Flows" },
            { label: flowName },
          ]
    }
    lead={
      <div className="flex items-center max-sm:hidden" data-wide-only>
        <span aria-hidden="true" className="bg-wz-border mx-1 h-4 w-px" />
        <FlowSections current="runs" flowId={flowId} />
      </div>
    }
    linkComponent={Link}
  />
);

const RunLine = ({ flowId, run }: { flowId: string; run: RunRow }) => {
  const tone = runTone(run.status);
  const running = run.status === "RUNNING";
  return (
    <Link
      className={cn(
        COLUMNS,
        "border-wz-line-1 hover:bg-wz-subtle text-wz-fg grid min-h-[52px] items-center gap-3 border-t px-4 no-underline",
        "max-sm:border-wz-line-2 max-sm:flex max-sm:min-h-0 max-sm:flex-wrap max-sm:gap-x-2 max-sm:gap-y-1 max-sm:rounded-[12px] max-sm:border max-sm:p-3"
      )}
      href={`/flows/${flowId}/runs/${run.id}`}
    >
      <span className="flex flex-col max-sm:w-full max-sm:flex-row max-sm:items-baseline max-sm:gap-2">
        <span className="font-medium tabular-nums">#{run.number}</span>
        <span className="text-wz-fg-4 text-xs">
          {runTriggerName(run.triggerType)}
        </span>
      </span>
      <span className="flex min-w-0 flex-col gap-[5px] max-sm:w-full">
        <span
          className={cn("flex items-center gap-2 text-[13px]", tone.fg)}
          data-testid="run-status-line"
        >
          <span
            className={cn(
              "size-[7px] flex-none rounded-full",
              tone.dot,
              tone.pulse && "wz-pulse"
            )}
          />
          {runStatusLine(run.status, run.itemCounts)}
        </span>
        {running ? (
          <span className="bg-wz-line-2 h-1 w-40 overflow-hidden rounded-full">
            <span
              className="bg-wz-accent block h-full rounded-full transition-[width] duration-600"
              style={{ width: `${runProgress(run.itemCounts)}%` }}
            />
          </span>
        ) : null}
      </span>
      <span className={cn("text-wz-fg-3 truncate text-[13px]", CARD_META)}>
        {run.storeName}
      </span>
      <span className={cn("text-wz-fg-4 text-[13px]", CARD_META)}>
        {formatWhen(run.startedAt ?? run.createdAt)}
      </span>
      <span
        className={cn(
          "text-wz-fg-3 truncate text-[13px] max-sm:inline",
          WIDE_ONLY,
          CARD_META
        )}
      >
        {runStarter(run)}
      </span>
      <span
        className={cn(
          "text-wz-fg-4 text-[13px] tabular-nums max-sm:inline",
          WIDE_ONLY,
          CARD_META
        )}
      >
        {run.startedAt && !running
          ? formatDuration(run.startedAt, run.completedAt)
          : "—"}
      </span>
      <span
        className={cn(
          "text-wz-fg-3 text-right text-[13px] tabular-nums max-sm:text-left",
          CARD_META
        )}
      >
        {runItemsLine(run.itemCounts)}
      </span>
    </Link>
  );
};

const Frame = ({
  children,
  flowId,
}: {
  children: ReactNode;
  flowId: string;
}) => (
  <PageFrame>
    {/* Phones switch sections here; wider screens have them in the header. */}
    {usePhone() ? <FlowSections current="runs" flowId={flowId} phone /> : null}
    <PageTitle
      actions={
        <Button
          nativeButton={false}
          render={<Link href={`/flows/${flowId}`} />}
          variant="secondary"
        >
          <Workflow />
          Open the flow
        </Button>
      }
      description="Every run of this flow, with its per-step trace. Runs in progress keep going when you leave this page."
      title="Runs"
    />
    {children}
  </PageFrame>
);

export function RunsPanel({ flowId }: { flowId: string }) {
  const runs = useInfiniteQuery({
    getNextPageParam: (lastPage: RunsPage) =>
      lastPage.pageInfo.nextCursor ?? undefined,
    // An empty cursor means the first page.
    initialPageParam: "",
    queryFn: ({ pageParam }): Promise<RunsPage> =>
      apiClient.flows.runs.list({
        flowId,
        limit: PAGE_SIZE,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    queryKey: ["flow-runs", flowId],
    // Keeps refreshing only while a listed run can still change.
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) =>
        page.data.some((run) => isRunActive(run.status))
      )
        ? REFRESH_INTERVAL_MS
        : false,
  });

  if (runs.isError) {
    return (
      <Frame flowId={flowId}>
        <StateCard
          actions={
            <Button onClick={() => runs.refetch()} variant="secondary">
              Try again
            </Button>
          }
          icon={<TriangleAlert />}
          title="Couldn't load runs"
        >
          {getApiErrorMessage(runs.error, "Runs in progress are not affected.")}
        </StateCard>
      </Frame>
    );
  }
  const rows = runs.data?.pages.flatMap((page) => page.data) ?? [];
  if (!runs.isPending && rows.length === 0) {
    return (
      <Frame flowId={flowId}>
        <StateCard
          actions={
            <Button
              nativeButton={false}
              render={<Link href={`/flows/${flowId}`} />}
              variant="secondary"
            >
              Open the flow
            </Button>
          }
          icon={<History />}
          title="This flow has not run yet"
        >
          Open the flow and choose Run… to start one. Every run is listed here
          with its per-step trace.
        </StateCard>
      </Frame>
    );
  }

  return (
    <Frame flowId={flowId}>
      <section
        aria-label="Runs"
        className="bg-wz-panel border-wz-line-2 overflow-hidden rounded-[12px] border max-sm:flex max-sm:flex-col max-sm:gap-2 max-sm:overflow-visible max-sm:border-0 max-sm:bg-transparent"
      >
        <div
          className={cn(
            COLUMNS,
            "text-wz-fg-4 grid gap-3 px-4 py-2.5 text-xs max-sm:hidden"
          )}
        >
          <span>Run</span>
          <span>Status</span>
          <span>Store</span>
          <span>Started</span>
          <span className={WIDE_ONLY}>Started by</span>
          <span className={WIDE_ONLY}>Duration</span>
          <span className="text-right">Items</span>
        </div>
        {runs.isPending ? (
          <p className="border-wz-line-1 text-wz-fg-4 border-t px-4 py-4 text-[13px]">
            Loading runs…
          </p>
        ) : (
          rows.map((run) => <RunLine flowId={flowId} key={run.id} run={run} />)
        )}
      </section>
      {runs.hasNextPage ? (
        <Button
          className="self-start"
          disabled={runs.isFetchingNextPage}
          onClick={() => runs.fetchNextPage()}
          variant="secondary"
        >
          {runs.isFetchingNextPage ? "Loading…" : "Load older runs"}
        </Button>
      ) : null}
    </Frame>
  );
}
