"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  ActionButton,
  Button,
  ChevronDown,
  cn,
  Download,
  ErrorAlert,
  SearchInput,
  SegmentedControl,
  SkeletonRows,
  useAction,
} from "@repo/design-system";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { notifyLoad } from "../../lib/action-toast";
import { formatWhen } from "../../lib/format";
import { GRID, gridColumns, SettingsCard, TableHead } from "../settings-ui";
import { AUDIT_FILTERS, type AuditFilter } from "./access-model";

type AuditPage = Awaited<ReturnType<typeof apiClient.organizations.auditLogs>>;
type AuditEvent = AuditPage["data"][number];
type Metadata = Record<string, unknown>;

const PAGE_SIZE = 25;
const EXPORT_PAGE_SIZE = 100;
const SEARCH_DELAY_MS = 300;
const COLUMNS = "130px minmax(0,1fr) minmax(0,1.2fr) minmax(0,1.4fr) 24px";
/** Phones keep when and what; the member and target are in the details. */
const PHONE_COLUMNS = "96px minmax(0,1fr) 24px";

const text = (metadata: Metadata, field: string) => {
  const value = metadata[field];
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
};

const runTarget = (metadata: Metadata) =>
  `${text(metadata, "flowName")} #${text(metadata, "runNumber")}${
    text(metadata, "shopDomain") ? ` on ${text(metadata, "shopDomain")}` : ""
  }`;

/** Which metadata names an event's target, where the target id alone says little. */
const TARGETS: Record<string, string | ((metadata: Metadata) => string)> = {
  "database.backup.deleted": "connectionName",
  "database.backup.downloaded": "connectionName",
  "database.backup.started": "connectionName",
  "database.connection.created": "name",
  "database.connection.deleted": "name",
  "database.connection.updated": "name",
  "database.query.requested": (metadata) =>
    `${text(metadata, "name")} · ${metadata.write ? "Write" : "Read only"}`,
  "flow.activated": (metadata) =>
    `${text(metadata, "flowName")} · ${text(metadata, "shopDomain")}`,
  "flow.created": "name",
  "flow.deactivated": (metadata) =>
    `${text(metadata, "flowName")} · ${text(metadata, "shopDomain")}`,
  "flow.run.canceled": runTarget,
  "flow.run.started": runTarget,
  "flow.version_saved": (metadata) =>
    `${text(metadata, "name")} · v${text(metadata, "version")}`,
  "invitation.accepted": "email",
  "invitation.created": "email",
  "invitation.renewed": "email",
  "member.removed": "name",
  "member.restored": "name",
  "member.role_updated": "roleName",
  "organization.created": "name",
  "organization.renamed": "to",
  "role.created": "name",
  "role.deleted": "name",
  "role.updated": "name",
  "shopify.app.created": "name",
  "shopify.app.deleted": "name",
  "shopify.app.updated": "name",
  "shopify.graphql.mutation": "shopDomain",
  "shopify.graphql.query": "shopDomain",
  "shopify.store.connected": "shopDomain",
  "shopify.store.disconnected": "shopDomain",
  "shopify.store.environment_changed": "shopDomain",
  "shopify.store.oauth_started": "shopDomain",
};

const asMetadata = (value: unknown): Metadata =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Metadata)
    : {};

const targetOf = (event: AuditEvent) => {
  const pick = TARGETS[event.action];
  const metadata = asMetadata(event.metadata);
  const named =
    typeof pick === "function" ? pick(metadata) : text(metadata, pick ?? "");
  return named || [event.targetType, event.targetId].filter(Boolean).join(" ");
};

const valueText = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value);

/** The event's metadata, one `key: value` line each. */
const detailOf = (event: AuditEvent) => {
  const lines = Object.entries(asMetadata(event.metadata)).map(
    ([key, value]) => `${key}: ${valueText(value)}`
  );
  if (event.targetId) {
    lines.push(
      `${(event.targetType ?? "target").toLowerCase()}: ${event.targetId}`
    );
  }
  return lines.join("\n") || "No more details were recorded.";
};

const CSV_QUOTED = /[",\n]/;

const csvCell = (value: string) =>
  CSV_QUOTED.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

const toCsv = (events: readonly AuditEvent[]) =>
  [
    ["When", "Member", "Email", "Action", "Target", "Details"],
    ...events.map((event) => [
      new Date(event.createdAt).toISOString(),
      event.actor?.name ?? "System",
      event.actor?.email ?? "",
      event.action,
      targetOf(event),
      JSON.stringify(event.metadata ?? {}),
    ]),
  ]
    .map((row) => row.map(csvCell).join(","))
    .join("\n");

const download = (name: string, body: string) => {
  const url = URL.createObjectURL(new Blob([body], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
};

const useDebounced = (value: string) => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [value]);
  return settled;
};

const AuditRow = ({ event }: { event: AuditEvent }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        aria-expanded={open}
        className={cn(
          GRID,
          "border-wz-line-1 hover:bg-wz-subtle focus-visible:outline-wz-accent min-h-[46px] w-full items-center gap-3 border-t px-4 text-left outline-none focus-visible:outline-2 focus-visible:-outline-offset-2"
        )}
        onClick={() => setOpen((current) => !current)}
        style={gridColumns(COLUMNS, PHONE_COLUMNS)}
        type="button"
      >
        <time
          className="text-wz-fg-4 text-[13px] tabular-nums"
          dateTime={new Date(event.createdAt).toISOString()}
        >
          {formatWhen(event.createdAt)}
        </time>
        <span className="truncate text-[13px] font-medium max-sm:hidden">
          {event.actor?.name ?? "System"}
        </span>
        <span className="text-wz-fg-2 truncate font-mono text-[12px]">
          {event.action}
        </span>
        <span className="text-wz-fg-3 truncate text-[13px] max-sm:hidden">
          {targetOf(event)}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "text-wz-fg-4 size-[15px] transition-transform",
            open && "rotate-180"
          )}
        />
      </button>
      {open ? (
        <pre className="wz-up bg-wz-subtle text-wz-fg-3 border-wz-line-1 m-0 border-t px-4 py-3 font-mono text-[12px] leading-[1.6] break-all whitespace-pre-wrap">
          <span className="text-wz-fg-2 sm:hidden">
            {event.actor?.name ?? "System"} · {targetOf(event)}
            {"\n"}
          </span>
          {detailOf(event)}
        </pre>
      ) : null}
    </>
  );
};

/** Every recorded action, by category and by member or target. */
export function AuditView({ organizationId }: { organizationId: string }) {
  const [filter, setFilter] = useState<AuditFilter>("all");
  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim());
  const prefixes =
    AUDIT_FILTERS.find((item) => item.value === filter)?.prefixes ?? "";
  const load = (cursor: string, limit: number) =>
    apiClient.organizations.auditLogs({
      limit,
      organizationId,
      ...(prefixes ? { actionPrefix: prefixes } : {}),
      ...(query ? { query } : {}),
      ...(cursor ? { cursor } : {}),
    });
  const events = useInfiniteQuery({
    getNextPageParam: (lastPage: AuditPage) =>
      lastPage.pageInfo.nextCursor ?? undefined,
    // An empty cursor means the first page.
    initialPageParam: "",
    queryFn: ({ pageParam }): Promise<AuditPage> => load(pageParam, PAGE_SIZE),
    queryKey: ["audit-log", organizationId, filter, query],
  });
  const exporter = useAction({
    failure: (cause) => ({
      description: getApiErrorMessage(cause, "Try again."),
      title: "Couldn't export the audit log",
    }),
    run: async () => {
      const all: AuditEvent[] = [];
      let cursor = "";
      do {
        const page = await load(cursor, EXPORT_PAGE_SIZE);
        all.push(...page.data);
        cursor = page.pageInfo.nextCursor ?? "";
      } while (cursor);
      download(
        `audit-log-${new Date().toISOString().slice(0, 10)}.csv`,
        toCsv(all)
      );
    },
  });
  const list = events.data?.pages.flatMap((page) => page.data) ?? [];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <SegmentedControl
          aria-label="Audit category"
          onValueChange={setFilter}
          options={AUDIT_FILTERS.map((item) => ({
            label: item.label,
            value: item.value,
          }))}
          value={filter}
        />
        <SearchInput
          aria-label="Filter by member or target"
          className="h-8 w-[240px]"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Member or target"
          value={search}
        />
        <span className="flex-1" />
        <ActionButton
          action={exporter}
          className="min-w-[124px]"
          doneLabel="Exported"
          pendingLabel="Exporting…"
          variant="secondary"
        >
          <Download aria-hidden="true" />
          Export CSV
        </ActionButton>
      </div>
      {events.isError ? (
        <ErrorAlert
          message="Events are still being recorded."
          onRetry={() =>
            notifyLoad(events.refetch({ throwOnError: true }), "audit events")
          }
          title="Couldn't load the audit log."
        />
      ) : (
        <SettingsCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[680px] pt-3 max-sm:min-w-0">
              <TableHead
                columns={COLUMNS}
                labels={["When", "Member", "Action", "Target", ""]}
                phone={PHONE_COLUMNS}
                phoneHidden={[1, 3]}
              />
              {events.isPending ? (
                <SkeletonRows columns={COLUMNS} count={5} />
              ) : null}
              {list.map((event) => (
                <AuditRow event={event} key={event.id} />
              ))}
              {events.isSuccess && list.length === 0 ? (
                <div className="border-wz-line-1 text-wz-fg-4 border-t p-4">
                  No audit events match these filters.
                </div>
              ) : null}
              {events.hasNextPage ? (
                <Button
                  className="border-wz-line-1 text-wz-fg-3 h-10 w-full rounded-none border-0 border-t"
                  disabled={events.isFetchingNextPage}
                  onClick={() =>
                    notifyLoad(
                      events.fetchNextPage({ throwOnError: true }),
                      "audit events"
                    )
                  }
                  variant="ghost"
                >
                  {events.isFetchingNextPage ? "Loading…" : "Load more"}
                </Button>
              ) : null}
            </div>
          </div>
        </SettingsCard>
      )}
      <p className="text-wz-fg-4 m-0 text-[12.5px]">
        Events are kept for 400 days.
      </p>
    </>
  );
}
