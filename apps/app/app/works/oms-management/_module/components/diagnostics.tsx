"use client";
import { Button, ChevronRight } from "@repo/design-system";
import { Skeleton } from "@repo/design-system/components/ui/skeleton";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Actor, PublicProfile } from "../lib/contracts";
import { queryKey } from "../lib/contracts";
import { managementHref } from "../lib/navigation";
import { request } from "./management-app";
import { ErrorNotice, Panel, refreshView } from "./oms-ui";
import { WorkflowLogs } from "./workflow-logs";
import {
  formatLogDate,
  formatLogLabel,
  type WorkflowRun,
} from "./workflow-types";

type RecordValue = Record<string, unknown>;

export function Diagnostics(props: {
  profile: PublicProfile;
  actor: Actor;
  section: string;
}) {
  if (props.section === "logs") {
    return <WorkflowLogs actor={props.actor} profile={props.profile} />;
  }
  return <GeneralDiagnostics {...props} />;
}

const OVERVIEW_ROW =
  "grid grid-cols-[100px_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,2fr)_150px] items-center gap-3 px-4";

function GeneralDiagnostics({
  profile,
  actor,
}: {
  profile: PublicProfile;
  actor: Actor;
}) {
  const router = useRouter();
  const ref = { profileId: profile.id, revision: profile.revision };
  const query = useQuery({
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        profileId: ref.profileId,
        resource: "overview",
        revision: String(ref.revision),
      });
      return request<{ target: typeof ref; data: RecordValue }>(
        `diagnostics?${params}`,
        { signal }
      );
    },
    queryKey: queryKey(actor.id, ref, "configured", "overview"),
  });
  const logsHref = managementHref("logs", profile.id);
  const openRun = (id: string) =>
    router.push(`${logsHref}&${new URLSearchParams({ run: id })}`);
  const data =
    query.data?.target.profileId === ref.profileId &&
    query.data?.target.revision === ref.revision
      ? query.data.data
      : undefined;
  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3" role="status">
        <span className="sr-only">Loading {profile.name}…</span>
        <div className="grid grid-cols-3 gap-3">
          <Skeleton className="h-[86px] rounded-[12px]" />
          <Skeleton className="h-[86px] rounded-[12px]" />
          <Skeleton className="h-[86px] rounded-[12px]" />
        </div>
        <Skeleton className="h-52 rounded-[12px]" />
      </div>
    );
  }
  if (query.error) {
    return (
      <Panel title="Couldn't load the overview">
        <ErrorNotice message={query.error.message} />
        <div>
          <Button
            className="h-8"
            onClick={() =>
              refreshView(query.refetch({ throwOnError: true }), "diagnostics")
            }
            variant="secondary"
          >
            Try again
          </Button>
        </div>
      </Panel>
    );
  }
  if (!data) {
    return null;
  }
  const failures = ((data.failures as RecordValue)?.rows ?? []) as FailedRun[];
  const apiOn = data.api !== "not-configured";
  return (
    <>
      <div className="grid gap-3 max-sm:grid-cols-3 max-sm:gap-2 md:grid-cols-3">
        <Metric
          dot={apiOn ? "var(--wz-amber)" : "var(--wz-dim)"}
          label="OMS API"
          note={
            apiOn
              ? "Commands check the API before they run"
              : "No service token saved for this connection"
          }
          value={apiOn ? "Unverified" : "Not configured"}
        />
        <Metric
          dot="var(--wz-green)"
          label="Database"
          note={`${profile.databaseLabel} · revision ${profile.revision}`}
          value="Reachable"
        />
        <Metric
          dot={profile.writable ? "var(--wz-green)" : "var(--wz-dim)"}
          label="Write access"
          note={
            profile.writable
              ? "Settings changes and commands are allowed"
              : "Read-only until you allow writes"
          }
          value={profile.writable ? "On" : "Off"}
        />
      </div>
      <section className="border-wz-line-2 bg-wz-panel overflow-hidden rounded-[12px] border">
        <div className="flex items-center gap-2.5 px-4 py-3.5">
          <h2 className="m-0 flex-1 text-[15px] font-semibold">
            Recent failed workflows
          </h2>
          <Link
            className="text-wz-accent-2 hover:text-wz-accent-3 text-[13px] no-underline max-xl:inline-flex max-xl:min-h-8 max-xl:items-center"
            href={`${logsHref}&status=FAILED`}
          >
            Open in Debug logs
          </Link>
        </div>
        <FailedRunsTable onOpen={openRun} rows={failures} />
      </section>
    </>
  );
}

function Metric({
  dot,
  label,
  note,
  value,
}: {
  dot: string;
  label: string;
  note: string;
  value: string;
}) {
  return (
    <div className="border-wz-line-2 bg-wz-panel flex min-w-0 flex-col gap-1.5 rounded-[12px] border px-4 py-3.5 max-sm:gap-1 max-sm:px-3 max-sm:py-2.5">
      <span className="text-wz-fg-4 truncate text-[12px]">{label}</span>
      <span className="flex items-center gap-2 font-medium max-sm:text-[13.5px]">
        <span
          aria-hidden="true"
          className="size-2 flex-none rounded-full"
          style={{ background: dot }}
        />
        {value}
      </span>
      {/* Phones show three metrics in a row, without the notes. */}
      <span className="text-wz-fg-4 truncate text-[12.5px] max-sm:hidden">
        {note}
      </span>
    </div>
  );
}

type FailedRun = WorkflowRun & {
  logs?: { errorMessage: string | null; message: string }[];
};

/** The last thing a failed run logged: its error, else its final message. */
const failureReason = (run: FailedRun) => {
  const last = run.logs?.at(-1);
  return last?.errorMessage || last?.message || "—";
};

/** A failed run on phones: its name and error, then its ID and time. */
const PhoneFailedRun = ({ run }: { run: FailedRun }) => (
  <>
    <span
      aria-hidden="true"
      className="bg-wz-red mt-1.5 size-2 flex-none self-start rounded-full sm:hidden"
    />
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:hidden">
      <span className="truncate text-[13.5px] font-medium">
        {run.title || run.workflowKey}
      </span>
      <span className="text-wz-red-3 truncate text-[12.5px]">
        {failureReason(run)}
      </span>
      <span className="text-wz-fg-4 truncate text-[12px] tabular-nums">
        #{shortId(run.id)} · {formatLogDate(run.createdAt)}
      </span>
    </span>
    <ChevronRight
      aria-hidden="true"
      className="text-wz-fg-4 size-4 flex-none sm:hidden"
    />
  </>
);

const shortId = (id: string) =>
  id.length > 12 ? `${id.slice(0, 4)}…${id.slice(-3)}` : id;

function FailedRunsTable({
  rows,
  onOpen,
}: {
  rows: FailedRun[];
  onOpen: (id: string) => void;
}) {
  if (rows.length === 0) {
    return (
      <div className="border-wz-line-1 text-wz-fg-4 border-t p-4 text-[13px]">
        No failed workflows. Recent failures will appear here.
      </div>
    );
  }
  return (
    <div>
      <div
        className={`${OVERVIEW_ROW} text-wz-fg-4 pb-2 text-[12px] max-sm:hidden`}
      >
        <span>Run</span>
        <span>Workflow</span>
        <span>Module</span>
        <span>Error</span>
        <span>When</span>
      </div>
      {rows.map((run) => (
        <button
          aria-label={`Open run ${run.id}`}
          className={`${OVERVIEW_ROW} border-wz-line-1 hover:bg-wz-subtle focus-visible:ring-wz-accent min-h-12 w-full border-0 border-t bg-transparent text-left outline-none focus-visible:ring-2 focus-visible:ring-inset max-sm:flex max-sm:py-3 max-sm:pr-2 [&>[data-cell]]:max-sm:hidden`}
          key={run.id}
          onClick={() => onOpen(run.id)}
          type="button"
        >
          <PhoneFailedRun run={run} />
          <span className="font-mono text-[12.5px]" data-cell="" title={run.id}>
            {shortId(run.id)}
          </span>
          <span className="truncate font-medium" data-cell="" title={run.title}>
            {run.title || run.workflowKey}
          </span>
          <span
            className="text-wz-fg-3 truncate font-mono text-[12px]"
            data-cell=""
          >
            {run.module ? formatLogLabel(run.module) : "—"}
          </span>
          <span
            className="text-wz-red-3 truncate text-[13px]"
            data-cell=""
            title={failureReason(run)}
          >
            {failureReason(run)}
          </span>
          <span
            className="text-wz-fg-4 text-[13px] whitespace-nowrap tabular-nums"
            data-cell=""
          >
            {formatLogDate(run.createdAt)}
          </span>
        </button>
      ))}
    </div>
  );
}
