"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  ActionButton,
  Braces,
  CardChevron,
  Check,
  ChevronRight,
  CircleCheck,
  cn,
  Database,
  PageFrame,
  Plus,
  ShellActions,
  SquareCode,
  Store as StoreIcon,
  useAction,
  usePhone,
  Workflow,
} from "@repo/design-system";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import { flowState } from "../flows/flow-labels";
import { useActiveOrganization } from "../lib/active-organization";
import {
  type AttentionItem,
  attentionItems,
  isRunFailed,
} from "../lib/attention";
import { formatDuration, formatRelative, formatWhen } from "../lib/format";
import { type Permission, usePermissions } from "../lib/permissions";
import {
  type FlowListItem,
  isRunActive,
  type OrganizationOverview,
  type OrganizationRun,
  queryKeys,
  type Store,
  useDatabaseConnections,
  useFlows,
  useOrganizationOverview,
  useOrganizationRuns,
  useStores,
} from "../lib/queries";
import { summarizeItems } from "../lib/run-items-bar";

const CARD = "bg-wz-panel border-wz-line-2 rounded-[12px] border";
const ROW = "border-wz-line-1 border-t";
const NAV = "hover:bg-wz-subtle transition-colors";
const H2 = "m-0 text-[15px] font-semibold";
// On phones a card section drops its frame: the heading sits above and the
// rows keep a bordered box of their own.
const PHONE_SECTION =
  "max-sm:overflow-visible max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent";
const PHONE_HEAD = "max-sm:px-0 max-sm:pt-0 max-sm:pb-2.5";
const PHONE_LIST =
  "max-sm:border-wz-line-2 max-sm:overflow-hidden max-sm:rounded-[12px] max-sm:border";
const PHONE_FIRST_ROW = "max-sm:first:border-t-0";
const SMALL_BUTTON =
  "inline-flex h-[30px] items-center gap-1.5 rounded-[8px] border px-3 text-[13px] font-medium";
const SECONDARY =
  "border-wz-border bg-wz-surface text-wz-fg hover:border-wz-border-3 hover:bg-wz-hover";
const PRIMARY =
  "border-wz-pri bg-wz-pri text-wz-on-pri hover:border-wz-pri-hover hover:bg-wz-pri-hover";
// Below 1280px the kind and duration columns go.
const RUN_GRID =
  "grid grid-cols-[minmax(0,2fr)_90px_minmax(0,1.2fr)_minmax(0,1.4fr)_90px_80px] gap-3 max-xl:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_90px]";
const RECENT_RUNS = 5;

const COUNT_WORDS = ["No steps", "One step", "Two steps", "Three steps"];

const greetingFor = (hour: number) => {
  if (hour < 12) {
    return "Good morning";
  }
  if (hour < 18) {
    return "Good afternoon";
  }
  return "Good evening";
};

/** "02:00 today" reads better after "Last one" than "Today 02:00". */
const RECENT_DAY = /^(Today|Yesterday) (.*)$/;

const lastOne = (value: Date | string) => {
  const when = formatWhen(value);
  const match = RECENT_DAY.exec(when);
  return match ? `${match[2]} ${match[1]?.toLowerCase()}` : when;
};

/** "6.2s" under a minute, then "3m 1s". */
const formatMs = (ms: number | null) => {
  if (ms === null) {
    return "—";
  }
  return ms < 60_000
    ? `${(ms / 1000).toFixed(1)}s`
    : formatDuration(new Date(0), new Date(ms));
};

const tint = (color: string, pct: number) =>
  `color-mix(in srgb, var(--wz-${color}) ${pct}%, transparent)`;

/* ------------------------------------------------------------------ setup */

const SetupStep = ({
  action,
  description,
  done,
  href,
  number,
  primary,
  title,
}: {
  action: string | null;
  description: string;
  done: boolean;
  href: string;
  number: number;
  primary: boolean;
  title: string;
}) => (
  <div
    className={cn(
      ROW,
      "flex items-center gap-3.5 px-4 py-3.5 max-sm:gap-3 max-sm:px-3"
    )}
  >
    {done ? (
      <span
        className="text-wz-green-2 grid size-[22px] flex-none place-items-center rounded-full"
        style={{ background: tint("green", 14) }}
      >
        <Check aria-hidden="true" className="size-[13px] stroke-[2.5]" />
      </span>
    ) : (
      <span className="border-wz-faint text-wz-fg-4 grid size-[22px] flex-none place-items-center rounded-full border border-dashed text-[11px] font-semibold">
        {number}
      </span>
    )}
    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className={cn("font-medium", done && "text-wz-fg-4 line-through")}>
        {title}
        {done ? <span className="sr-only"> (done)</span> : null}
      </span>
      <span className="text-wz-fg-4 text-[13px] max-sm:text-[12.5px]">
        {description}
      </span>
    </div>
    {!done && action ? (
      <Link
        className={cn(SMALL_BUTTON, primary ? PRIMARY : SECONDARY)}
        href={href}
      >
        {action}
      </Link>
    ) : null}
  </div>
);

const SetupCard = ({
  can,
  setup,
}: {
  can: (permission: Permission) => boolean;
  setup: OrganizationOverview["setup"];
}) => {
  const steps = [
    {
      action: null,
      description: "Wizdek is ready. Everything you add belongs to it.",
      done: true,
      href: "/settings",
      title: "Create your organization",
    },
    {
      action: can("stores:manage") ? "Connect a store" : null,
      description:
        "Paste an Admin API token, use app credentials or install through OAuth.",
      done: setup.hasStore,
      href: "/stores/new",
      title: "Connect your first store",
    },
    {
      action: can("members:invite") ? "Invite people" : null,
      description: "Teammates see the same stores, queries and runs.",
      done: setup.hasTeammates,
      href: "/settings/members",
      title: "Invite your team",
    },
    {
      action: can("graphql:query") ? "Open console" : null,
      description: "Open the GraphQL console against the store you connected.",
      done: setup.hasQuery,
      href: "/graphql",
      title: "Run your first query",
    },
  ];
  const done = steps.filter((item) => item.done).length;
  return (
    <section
      aria-labelledby="setup-title"
      className={cn(CARD, "overflow-hidden")}
    >
      <div className="flex flex-wrap items-center gap-3 px-4 py-3.5 max-sm:gap-x-3 max-sm:gap-y-2 max-sm:px-3">
        <h2 className={cn(H2, "flex-1 max-sm:basis-full")} id="setup-title">
          Get Wizdek set up
        </h2>
        <span className="text-wz-fg-4 text-[12px] tabular-nums">
          {done} of {steps.length} done
        </span>
        <span
          aria-hidden="true"
          className="bg-wz-line-2 h-1 w-[120px] overflow-hidden rounded-full max-sm:w-auto max-sm:flex-1"
        >
          <span
            className="bg-wz-accent block h-full rounded-full"
            style={{ width: `${(done / steps.length) * 100}%` }}
          />
        </span>
      </div>
      {steps.map((item, index) => (
        <SetupStep
          key={item.title}
          number={index + 1}
          primary={index === 1}
          {...item}
        />
      ))}
    </section>
  );
};

/* ------------------------------------------------------------------ stats */

interface Stat {
  label: string;
  note: string;
  tone: "accent" | "amber" | "muted" | "red";
  value: number;
}

const NOTE_TONES: Record<Stat["tone"], string> = {
  accent: "text-wz-accent-3",
  amber: "text-wz-amber-2",
  muted: "text-wz-fg-4",
  red: "text-wz-red-3",
};

const StatCard = ({ label, note, tone, value }: Stat) => (
  <div
    className={cn(
      CARD,
      "flex flex-col gap-1 px-4 py-3.5 max-sm:gap-0.5 max-sm:p-3"
    )}
  >
    <span className="text-wz-fg-4 text-[12px]">{label}</span>
    <span className="text-[24px] font-semibold tracking-[-0.02em] tabular-nums max-sm:text-[22px]">
      {value.toLocaleString()}
    </span>
    <span className={cn("text-[12px]", NOTE_TONES[tone])}>{note}</span>
  </div>
);

/* -------------------------------------------------------- needs attention */

const AttentionTile = ({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "amber" | "red";
}) => (
  <span
    className={cn(
      "grid size-8 flex-none place-items-center rounded-[8px] [&_svg]:size-4 [&_svg]:stroke-[1.75]",
      tone === "amber" ? "text-wz-amber-2" : "text-wz-red-3"
    )}
    style={{ background: tint(tone, 12) }}
  >
    {children}
  </span>
);

const AttentionText = ({
  description,
  name,
}: {
  description: string;
  name: string;
}) => (
  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
    <span className="truncate font-medium">{name}</span>
    <span
      className="text-wz-fg-3 truncate text-[13px] max-sm:text-[12.5px]"
      title={description}
    >
      {description}
    </span>
  </div>
);

const OpenLink = ({ children, href }: { children: string; href: string }) => (
  <Link className={cn(SMALL_BUTTON, SECONDARY)} href={href}>
    {children}
    <ChevronRight aria-hidden="true" className="size-3.5" />
  </Link>
);

/** Checks the store again; a store that answers is connected again. */
const ReconnectRow = ({
  organizationId,
  store,
}: {
  organizationId: string | null;
  store: Store;
}) => {
  const queryClient = useQueryClient();
  const holdMs = 1400;
  const action = useAction({
    failure: (cause) => ({
      description: getApiErrorMessage(cause, "Try again."),
      title: `Couldn't reconnect ${store.name}`,
    }),
    holdMs,
    onDone: () => {
      // The row leaves once the control has shown its success.
      setTimeout(() => {
        queryClient.invalidateQueries({
          queryKey: queryKeys.stores(organizationId),
        });
      }, holdMs);
    },
    run: async () => {
      const { data } = await apiClient.shopifyStores.checkHealth({
        storeId: store.id,
      });
      if (!data.ok) {
        // The check records why it failed; show the new reason on the row.
        await queryClient.invalidateQueries({
          queryKey: queryKeys.stores(organizationId),
        });
        throw new Error(data.error ?? `${store.name} did not answer.`);
      }
      return data.store;
    },
  });
  const done = action.phase === "done";
  return (
    <>
      <AttentionTile tone="amber">
        <StoreIcon aria-hidden="true" />
      </AttentionTile>
      <AttentionText
        description={
          store.lastHealthCheckError ??
          "Wizdek lost access to this store. Reconnect it to sync and run flows again."
        }
        name={store.name}
      />
      <ActionButton
        action={action}
        className={cn("h-[30px] min-w-[116px]", done && "text-wz-green-2")}
        disabled={action.busy}
        doneLabel="Reconnected"
        pendingLabel="Reconnecting…"
        variant={done ? "secondary" : "default"}
      >
        Reconnect
      </ActionButton>
    </>
  );
};

const AttentionRow = ({
  item,
  organizationId,
}: {
  item: AttentionItem;
  organizationId: string | null;
}) => {
  let content: ReactNode;
  if (item.kind === "store") {
    content = (
      <ReconnectRow organizationId={organizationId} store={item.store} />
    );
  } else if (item.kind === "run") {
    const { run } = item;
    const { failed, total } = summarizeItems(run.itemCounts);
    const when = formatRelative(run.createdAt);
    content = (
      <>
        <AttentionTile tone="red">
          <Workflow aria-hidden="true" />
        </AttentionTile>
        <AttentionText
          description={
            total > 0
              ? `${failed.toLocaleString()} of ${total.toLocaleString()} items failed on ${run.storeName} · ${when}`
              : `The run failed on ${run.storeName} · ${when}`
          }
          name={run.flowName}
        />
        <OpenLink href={`/flows/${run.flowId}/runs/${run.id}`}>
          Open run
        </OpenLink>
      </>
    );
  } else {
    const { connection } = item;
    const since = connection.lastCheckedAt
      ? `Unreachable since ${formatWhen(connection.lastCheckedAt)}.`
      : "Unreachable.";
    content = (
      <>
        <AttentionTile tone="red">
          <Database aria-hidden="true" />
        </AttentionTile>
        <AttentionText
          description={`${since} ${connection.lastCheckError ?? ""}`.trim()}
          name={connection.name}
        />
        <OpenLink href={`/database/${connection.id}`}>Open connection</OpenLink>
      </>
    );
  }
  return (
    <div
      className={cn(
        ROW,
        PHONE_FIRST_ROW,
        "flex items-center gap-3.5 px-4 py-3.5 max-sm:min-h-16 max-sm:gap-3 max-sm:px-3 max-sm:py-2.5"
      )}
    >
      {content}
    </div>
  );
};

const AttentionCard = ({
  items,
  organizationId,
}: {
  items: AttentionItem[];
  organizationId: string | null;
}) => (
  <section
    aria-labelledby="att-title"
    className={cn(CARD, PHONE_SECTION, "overflow-hidden")}
  >
    <div className={cn("flex items-center gap-2.5 px-4 py-3.5", PHONE_HEAD)}>
      <h2 className={H2} id="att-title">
        Needs attention
      </h2>
      {items.length ? (
        <span
          className="text-wz-amber-2 inline-flex h-5 items-center rounded-full px-[7px] text-[11px] font-medium tabular-nums"
          style={{ background: tint("amber", 12) }}
        >
          {items.length}
        </span>
      ) : null}
    </div>
    <div className={PHONE_LIST}>
      {items.map((item) => (
        <AttentionRow
          item={item}
          key={item.id}
          organizationId={organizationId}
        />
      ))}
      {items.length === 0 ? (
        <div
          className={cn(
            ROW,
            PHONE_FIRST_ROW,
            "wz-up text-wz-fg-3 flex items-center gap-2.5 p-4"
          )}
        >
          <CircleCheck aria-hidden="true" className="text-wz-green-2 size-4" />
          All clear. Stores, runs and databases are healthy.
        </div>
      ) : null}
    </div>
  </section>
);

/* ---------------------------------------------------------- quick starts */

/**
 * Phones show four short tiles: connecting a store takes the place of the
 * header button and of creating a function.
 */
const QUICK_STARTS: {
  description: string;
  href: string;
  icon: ReactNode;
  on?: "phone" | "wide";
  permission: Permission;
  short: string;
  title: string;
}[] = [
  {
    description: "Query or mutate a store from the console.",
    href: "/graphql",
    icon: <Braces />,
    permission: "graphql:query",
    short: "Run a query",
    title: "New GraphQL query",
  },
  {
    description: "Paste a token, use app credentials or install with OAuth.",
    href: "/stores/new",
    icon: <StoreIcon />,
    on: "phone",
    permission: "stores:manage",
    short: "Connect store",
    title: "Connect a store",
  },
  {
    description: "Chain a trigger, data steps and Shopify actions.",
    href: "/flows",
    icon: <Workflow />,
    permission: "flows:manage",
    short: "New flow",
    title: "Create a flow",
  },
  {
    description: "Write a script and run it with parameters.",
    href: "/functions",
    icon: <SquareCode />,
    on: "wide",
    permission: "functions:manage",
    short: "New function",
    title: "Create a function",
  },
  {
    description: "Take a full backup before a deploy.",
    href: "/database",
    icon: <Database />,
    permission: "databases:backup",
    short: "Back up now",
    title: "Back up a database",
  },
];

const ON_CLASS = { phone: "sm:hidden", wide: "max-sm:hidden" } as const;

const QuickStarts = ({ can }: { can: (permission: Permission) => boolean }) => {
  const items = QUICK_STARTS.filter(({ permission }) => can(permission));
  if (items.length === 0) {
    return null;
  }
  return (
    <section
      aria-labelledby="quick-title"
      className="flex flex-col gap-3 max-sm:gap-2.5"
    >
      <h2 className={H2} id="quick-title">
        Start something
      </h2>
      <div className="grid grid-cols-2 gap-3 max-sm:gap-2 lg:grid-cols-4">
        {items.map((item) => (
          <Link
            className={cn(
              CARD,
              NAV,
              "text-wz-fg flex flex-col gap-2.5 p-3.5",
              "max-sm:min-h-14 max-sm:flex-row max-sm:items-center max-sm:px-3 max-sm:py-0 max-sm:text-[13px] max-sm:font-medium",
              item.on && ON_CLASS[item.on]
            )}
            href={item.href}
            key={item.title}
          >
            <span className="bg-wz-raised border-wz-border text-wz-fg-2 grid size-[30px] flex-none place-items-center rounded-[8px] border max-sm:size-7 [&_svg]:size-4 [&_svg]:stroke-[1.75]">
              {item.icon}
            </span>
            <span className="sm:hidden">{item.short}</span>
            <span className="flex flex-col gap-0.5 max-sm:hidden">
              <span className="font-medium">{item.title}</span>
              <span className="text-wz-fg-4 text-[12.5px]">
                {item.description}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
};

/* ----------------------------------------------------------- recent runs */

type FunctionRun = NonNullable<
  OrganizationOverview["recentFunctionRuns"]
>[number];

interface RunRow {
  createdAt: Date;
  dot: "accent" | "gray" | "green" | "red";
  duration: string;
  href: string;
  id: string;
  kind: "Flow" | "Function";
  name: string;
  status: string;
  statusTone: "accent" | "muted" | "red";
  store: string;
}

const DOTS: Record<RunRow["dot"], string> = {
  accent: "bg-wz-accent wz-pulse",
  gray: "bg-wz-dim",
  green: "bg-wz-green",
  red: "bg-wz-red",
};

const STATUS_TONES: Record<RunRow["statusTone"], string> = {
  accent: "text-wz-accent-3",
  muted: "text-wz-fg-3",
  red: "text-wz-red-3",
};

const flowRow = (run: OrganizationRun): RunRow => {
  const { failed, running, succeeded, total } = summarizeItems(run.itemCounts);
  const base = {
    createdAt: new Date(run.createdAt),
    duration: run.completedAt
      ? formatDuration(run.startedAt ?? run.createdAt, run.completedAt)
      : "—",
    href: `/flows/${run.flowId}/runs/${run.id}`,
    id: `flow-${run.id}`,
    kind: "Flow" as const,
    name: run.flowName,
    store: run.storeName,
  };
  if (run.status === "QUEUED") {
    return { ...base, dot: "gray", status: "Queued", statusTone: "muted" };
  }
  if (isRunActive(run.status)) {
    return {
      ...base,
      dot: "accent",
      status:
        total > 0
          ? `Running · ${(total - running).toLocaleString()} / ${total.toLocaleString()}`
          : "Running",
      statusTone: "accent",
    };
  }
  if (run.status === "CANCELED") {
    return { ...base, dot: "gray", status: "Canceled", statusTone: "muted" };
  }
  const failedRun = isRunFailed(run.status);
  let status = failedRun ? "Failed" : "Succeeded";
  if (total > 0) {
    status = failed
      ? `${succeeded.toLocaleString()} succeeded · ${failed.toLocaleString()} failed`
      : `${succeeded.toLocaleString()} succeeded`;
  }
  return {
    ...base,
    dot: failedRun ? "red" : "green",
    status,
    statusTone: failedRun ? "red" : "muted",
  };
};

const FUNCTION_STATUS: Record<
  FunctionRun["status"],
  Pick<RunRow, "dot" | "status" | "statusTone">
> = {
  CANCELED: { dot: "gray", status: "Canceled", statusTone: "muted" },
  FAILED: { dot: "red", status: "Failed", statusTone: "red" },
  QUEUED: { dot: "gray", status: "Queued", statusTone: "muted" },
  RUNNING: { dot: "accent", status: "Running", statusTone: "accent" },
  SUCCEEDED: { dot: "green", status: "Succeeded", statusTone: "muted" },
  TIMED_OUT: { dot: "red", status: "Timed out", statusTone: "red" },
};

const functionRow = (run: FunctionRun): RunRow => {
  const state = FUNCTION_STATUS[run.status];
  const finished = !isRunActive(run.status) && run.status !== "TIMED_OUT";
  return {
    createdAt: new Date(run.createdAt),
    duration: formatMs(run.durationMs),
    href: `/functions/${run.functionId}?run=${run.id}`,
    id: `function-${run.id}`,
    kind: "Function",
    name: `${run.functionName} #${run.number}`,
    store: "—",
    ...state,
    status:
      finished && run.exitCode !== null ? `Exit ${run.exitCode}` : state.status,
  };
};

/** A recent run on phones: name, kind and status under it, when, chevron. */
const RecentRunLine = ({ row }: { row: RunRow }) => (
  <Link
    className={cn(
      ROW,
      NAV,
      PHONE_FIRST_ROW,
      "text-wz-fg flex min-h-[52px] items-center gap-3 px-3 py-2"
    )}
    href={row.href}
  >
    <span
      aria-hidden="true"
      className={cn("size-2 flex-none rounded-full", DOTS[row.dot])}
    />
    <span className="flex min-w-0 flex-1 flex-col leading-[1.3]">
      <span className="truncate font-medium">{row.name}</span>
      <span className="text-wz-fg-4 truncate text-[12.5px]">
        {row.kind} ·{" "}
        <span className={STATUS_TONES[row.statusTone]}>{row.status}</span>
        {row.store === "—" ? null : ` · ${row.store}`}
      </span>
    </span>
    <span className="text-wz-fg-4 flex-none text-[12.5px] tabular-nums">
      {formatRelative(row.createdAt)}
    </span>
    <CardChevron />
  </Link>
);

const NoRuns = () => (
  <div className={cn(ROW, PHONE_FIRST_ROW, "text-wz-fg-3 p-4")}>
    No runs yet. Runs of flows and functions show up here.
  </div>
);

const RecentRuns = ({ rows }: { rows: RunRow[] }) => {
  const phone = usePhone();
  return (
    <section
      aria-labelledby="runs-title"
      className={cn(CARD, PHONE_SECTION, "overflow-hidden")}
    >
      <div className={cn("flex items-center gap-2.5 px-4 py-3.5", PHONE_HEAD)}>
        <h2 className={cn(H2, "flex-1")} id="runs-title">
          Recent runs
        </h2>
        <Link
          className="text-wz-accent-2 hover:text-wz-accent-3 text-[13px]"
          href="/flows"
        >
          All flows
        </Link>
      </div>
      {phone ? (
        <div className={PHONE_LIST}>
          {rows.map((row) => (
            <RecentRunLine key={row.id} row={row} />
          ))}
          {rows.length === 0 ? <NoRuns /> : null}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="xl:min-w-[720px]">
            <div className={cn(RUN_GRID, "text-wz-fg-4 px-4 pb-2 text-[12px]")}>
              <span>Name</span>
              <span className="max-xl:hidden">Kind</span>
              <span>Store</span>
              <span>Status</span>
              <span>Started</span>
              <span className="text-right max-xl:hidden">Duration</span>
            </div>
            {rows.map((row) => (
              <Link
                className={cn(
                  ROW,
                  NAV,
                  RUN_GRID,
                  "text-wz-fg h-[46px] items-center px-4"
                )}
                href={row.href}
                key={row.id}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-[7px] flex-none rounded-full",
                      DOTS[row.dot]
                    )}
                  />
                  <span className="truncate font-medium">{row.name}</span>
                </span>
                <span className="text-wz-fg-4 text-[12px] max-xl:hidden">
                  {row.kind}
                </span>
                <span className="text-wz-fg-3 truncate text-[13px]">
                  {row.store}
                </span>
                <span
                  className={cn(
                    "truncate text-[13px] tabular-nums",
                    STATUS_TONES[row.statusTone]
                  )}
                >
                  {row.status}
                </span>
                <span className="text-wz-fg-4 text-[13px]">
                  {formatRelative(row.createdAt)}
                </span>
                <span className="text-wz-fg-4 text-right text-[13px] tabular-nums max-xl:hidden">
                  {row.duration}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
      {!phone && rows.length === 0 ? <NoRuns /> : null}
    </section>
  );
};

/* ---------------------------------------------------------------- page */

const storeStat = (stores: readonly Store[]): Stat => {
  const toReconnect = stores.filter(
    ({ status }) => status === "RECONNECT_REQUIRED"
  ).length;
  return {
    label: "Stores",
    note: toReconnect ? `${toReconnect} need a reconnect` : "All connected",
    tone: toReconnect ? "amber" : "muted",
    value: stores.length,
  };
};

const flowStat = (
  flows: readonly FlowListItem[],
  runs: readonly OrganizationRun[]
): Stat => {
  const running = runs.filter(({ status }) => isRunActive(status)).length;
  return {
    label: "Active flows",
    note: running ? `${running} running now` : "None running now",
    tone: running ? "accent" : "muted",
    value: flows.filter((flow) => flowState(flow) === "ACTIVE").length,
  };
};

const runsTodayStat = ({
  failed,
  total,
}: NonNullable<OrganizationOverview["runsToday"]>): Stat => ({
  label: "Runs today",
  note: failed ? `${failed} with failed items` : "No failures open",
  tone: failed ? "red" : "muted",
  value: total,
});

const backupStat = ({
  count,
  lastAt,
}: NonNullable<OrganizationOverview["backupsThisWeek"]>): Stat => ({
  label: "Backups this week",
  note: lastAt ? `Last one ${lastOne(lastAt)}` : "No backups yet",
  tone: "muted",
  value: count,
});

/** The figures the viewer may read, in the board's order. */
const statsOf = ({
  flows,
  overview,
  runs,
  stores,
}: {
  flows: readonly FlowListItem[] | undefined;
  overview: OrganizationOverview;
  runs: readonly OrganizationRun[];
  stores: readonly Store[] | undefined;
}) =>
  [
    stores ? storeStat(stores) : null,
    flows ? flowStat(flows, runs) : null,
    overview.runsToday ? runsTodayStat(overview.runsToday) : null,
    overview.backupsThisWeek ? backupStat(overview.backupsThisWeek) : null,
  ].filter((stat): stat is Stat => stat !== null);

const sublineOf = (attention: number) =>
  attention
    ? `${attention} ${attention === 1 ? "thing needs" : "things need"} you. Everything else is running normally.`
    : "Nothing needs you right now.";

const ConnectStoreAction = () => (
  <ShellActions>
    <Link className={cn(SMALL_BUTTON, SECONDARY, "h-8")} href="/stores/new">
      <Plus aria-hidden="true" className="size-[15px]" />
      Connect a store
    </Link>
  </ShellActions>
);

const Greeting = ({ subline, title }: { subline: string; title: string }) => (
  <div className="flex flex-col gap-1.5">
    <h1
      className="m-0 text-[24px] font-semibold tracking-[-0.02em] max-sm:text-[22px]"
      suppressHydrationWarning
    >
      {title}
    </h1>
    <p className="text-wz-fg-3 m-0 min-h-5">{subline}</p>
  </div>
);

/** Everything the dashboard reads; `overview` stays undefined until it all arrived. */
const useDashboardData = () => {
  const { organization } = useActiveOrganization();
  const organizationId = organization?.id ?? null;
  const { can, isLoading: permissionsLoading } = usePermissions();
  const canStores = can("stores:read");
  const canFlows = can("flows:read");
  const stores = useStores(organizationId, canStores);
  const runs = useOrganizationRuns(organizationId, canFlows);
  const flows = useFlows(organizationId, canFlows);
  const connections = useDatabaseConnections(
    organizationId,
    can("databases:read")
  );
  const { data: overview } = useOrganizationOverview(organizationId);
  const loading =
    permissionsLoading ||
    (canStores && stores.isPending) ||
    (canFlows && (runs.isPending || flows.isPending));
  return {
    can,
    connections: connections.data,
    flows: flows.data,
    organizationId,
    overview: loading ? undefined : overview,
    runs: runs.data,
    stores: stores.data,
  };
};

const RegularView = ({
  data,
  overview,
}: {
  data: ReturnType<typeof useDashboardData>;
  overview: OrganizationOverview;
}) => {
  const flowRuns = data.runs ?? [];
  const stats = statsOf({
    flows: data.flows,
    overview,
    runs: flowRuns,
    stores: data.stores,
  });
  const attention = attentionItems(data);
  const recentRows = [
    ...flowRuns.map(flowRow),
    ...(overview.recentFunctionRuns ?? []).map(functionRow),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, RECENT_RUNS);
  const showRuns = Boolean(data.runs) || overview.recentFunctionRuns !== null;
  return (
    <>
      {stats.length ? (
        <div className="grid grid-cols-2 gap-3 max-sm:gap-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <StatCard key={stat.label} {...stat} />
          ))}
        </div>
      ) : null}
      <AttentionCard items={attention} organizationId={data.organizationId} />
      <QuickStarts can={data.can} />
      {showRuns ? <RecentRuns rows={recentRows} /> : null}
    </>
  );
};

export const DashboardView = ({ firstName }: { firstName: string }) => {
  const data = useDashboardData();
  // Phones connect a store from a quick start tile, so the header stays away.
  const phone = usePhone();
  const { overview } = data;
  const setup = overview?.setup;
  const setupDone = setup
    ? [setup.hasStore, setup.hasTeammates, setup.hasQuery].filter(Boolean)
        .length
    : 0;
  const firstRun = overview !== undefined && setupDone < 3;

  const name = firstName ? `, ${firstName}` : "";
  let title = `${greetingFor(new Date().getHours())}${name}`;
  let subline = "";
  if (firstRun) {
    title = `Welcome to Wizdek${name}`;
    subline = `${COUNT_WORDS[3 - setupDone]} and your team can work on its stores from one place.`;
  } else if (overview) {
    subline = sublineOf(attentionItems(data).length);
  }

  let content: ReactNode = null;
  if (overview && firstRun) {
    content = (
      <>
        <SetupCard can={data.can} setup={overview.setup} />
        <QuickStarts can={data.can} />
      </>
    );
  } else if (overview) {
    content = <RegularView data={data} overview={overview} />;
  }

  return (
    <>
      {data.can("stores:manage") && !phone ? <ConnectStoreAction /> : null}
      <PageFrame className="gap-7 max-sm:gap-6">
        <Greeting subline={subline} title={title} />
        {content}
      </PageFrame>
    </>
  );
};
