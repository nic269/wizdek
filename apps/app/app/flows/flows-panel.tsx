"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Archive,
  ArchiveRestore,
  Button,
  Ellipsis,
  EmptyState,
  ErrorAlert,
  History,
  Input,
  NavTabs,
  notifyAction,
  PageHeader,
  PencilLine,
  Plus,
  ReadOnlyBanner,
  SkeletonRows,
  StatusBadge,
} from "@repo/design-system";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@repo/design-system/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@repo/design-system/components/ui/table";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { formatRelative, formatWhen } from "../lib/format";
import { usePermissions } from "../lib/permissions";
import { type FlowListItem, queryKeys, useFlows } from "../lib/queries";
import { CategoryChip, triggerName } from "./node-visuals";

const COLUMNS = "minmax(260px,2fr) 110px minmax(220px,1.4fr) 140px 90px";

const RenameDialog = ({
  flow,
  onClose,
  onRenamed,
}: {
  flow: FlowListItem | null;
  onClose: () => void;
  onRenamed: () => void;
}) => {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  useEffect(() => {
    setName(flow?.name ?? "");
    setError(null);
  }, [flow]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!flow) {
      return;
    }
    setIsPending(true);
    try {
      await notifyAction(apiClient.flows.update({ flowId: flow.id, name }), {
        error: "Could not rename the flow",
        loading: "Renaming flow…",
        success: "Flow renamed",
      });
      onRenamed();
      onClose();
    } catch (cause) {
      setError(getApiErrorMessage(cause, "Could not rename the flow."));
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Dialog
      onOpenChange={(open) => (open ? null : onClose())}
      open={flow !== null}
    >
      <DialogContent className="sm:max-w-[420px]">
        <form className="flex min-h-0 flex-col" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Rename flow</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <Input
              aria-label="New flow name"
              autoFocus
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              required
              value={name}
            />
            {error ? <ErrorAlert message={error} title="Not renamed." /> : null}
          </DialogBody>
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={isPending || !name.trim()} type="submit">
              {isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const lastRunMeta = (flow: FlowListItem) => {
  if (!flow.lastRun) {
    return "Never run";
  }
  const when =
    flow.lastRun.status === "RUNNING"
      ? `started ${formatRelative(flow.lastRun.createdAt)}`
      : formatRelative(flow.lastRun.createdAt);
  return `${flow.lastRun.storeName} · ${when}`;
};

const FlowRow = ({
  canManage,
  flow,
  onRename,
  onSetStatus,
}: {
  canManage: boolean;
  flow: FlowListItem;
  onRename: () => void;
  onSetStatus: (status: "ACTIVE" | "ARCHIVED") => void;
}) => {
  const router = useRouter();
  const href = `/flows/${flow.id}`;
  return (
    <TableRow
      className="cursor-pointer data-[archived=true]:opacity-60"
      data-archived={flow.status === "ARCHIVED"}
      data-testid={`flow-row-${flow.id}`}
      onClick={() => router.push(href)}
    >
      <TableCell className="h-[62px]">
        <div className="flex min-w-0 items-center gap-[11px]">
          <CategoryChip
            category="trigger"
            className="rounded-[7px]!"
            nodeType={flow.triggerType ?? "trigger.manual"}
          />
          <div className="min-w-0">
            <Link
              className="text-foreground block truncate text-sm leading-[1.3] font-semibold hover:underline"
              href={href}
              onClick={(event) => event.stopPropagation()}
            >
              {flow.name}
            </Link>
            <div className="text-muted-foreground truncate text-xs leading-[1.4]">
              {triggerName(flow.triggerType)} · {flow.stepCount} steps ·{" "}
              {flow.version === null ? "not saved" : `v${flow.version}`}
            </div>
          </div>
        </div>
      </TableCell>
      <TableCell>
        <StatusBadge status={flow.status} />
      </TableCell>
      <TableCell>
        <div className="flex min-w-0 items-center gap-2">
          {flow.lastRun ? (
            <StatusBadge status={flow.lastRun.status} />
          ) : (
            <StatusBadge tone="neutral">No runs</StatusBadge>
          )}
          <span className="text-muted-foreground truncate text-xs">
            {lastRunMeta(flow)}
          </span>
        </div>
      </TableCell>
      <TableCell className="text-muted-foreground text-sm">
        <span title={formatWhen(flow.updatedAt)}>
          {formatWhen(flow.updatedAt)}
        </span>
      </TableCell>
      <TableCell>
        <div className="flex justify-end gap-0.5">
          <Link
            aria-label={`Runs of ${flow.name}`}
            className="text-muted-foreground hover:bg-border hover:text-foreground grid size-[30px] place-items-center rounded-lg"
            href={`/flows/${flow.id}/runs`}
            onClick={(event) => event.stopPropagation()}
            title="Runs"
          >
            <History className="size-[15px]" />
          </Link>
          {canManage ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    aria-label={`More actions for ${flow.name}`}
                    className="text-muted-foreground hover:bg-border"
                    onClick={(event) => event.stopPropagation()}
                    size="icon-sm"
                    title="More"
                    variant="ghost"
                  />
                }
              >
                <Ellipsis className="size-[15px]" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-44"
                onClick={(event) => event.stopPropagation()}
              >
                <DropdownMenuItem onClick={onRename}>
                  <PencilLine />
                  Rename
                </DropdownMenuItem>
                {flow.status === "ARCHIVED" ? (
                  <DropdownMenuItem onClick={() => onSetStatus("ACTIVE")}>
                    <ArchiveRestore />
                    Restore
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => onSetStatus("ARCHIVED")}>
                    <Archive />
                    Archive
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </TableCell>
    </TableRow>
  );
};

const FlowTable = ({
  canManage,
  flows,
  isLoading,
  onRename,
  onSetStatus,
}: {
  canManage: boolean;
  flows: FlowListItem[];
  isLoading: boolean;
  onRename: (flow: FlowListItem) => void;
  onSetStatus: (flow: FlowListItem, status: "ACTIVE" | "ARCHIVED") => void;
}) => (
  <Table className="min-w-[860px] table-fixed">
    <TableHeader>
      <TableRow>
        <TableHead>Flow</TableHead>
        <TableHead className="w-[126px]">Status</TableHead>
        <TableHead className="w-[30%]">Last run</TableHead>
        <TableHead className="w-[156px]">Updated</TableHead>
        <TableHead className="w-[106px]">
          <span className="sr-only">Actions</span>
        </TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {isLoading ? (
        <TableRow className="hover:bg-transparent">
          <TableCell className="h-auto p-0" colSpan={5}>
            <SkeletonRows columns={COLUMNS} label="Loading flows" />
          </TableCell>
        </TableRow>
      ) : (
        flows.map((flow) => (
          <FlowRow
            canManage={canManage}
            flow={flow}
            key={flow.id}
            onRename={() => onRename(flow)}
            onSetStatus={(status) => onSetStatus(flow, status)}
          />
        ))
      )}
    </TableBody>
  </Table>
);

const FlowsReadOnlyBanner = ({ canRun }: { canRun: boolean }) => (
  <ReadOnlyBanner>
    {canRun ? (
      <>
        You can run flows, but only people with the{" "}
        <strong>Manage flows</strong> permission can create or edit them.
      </>
    ) : (
      <>
        You can view flows and their runs, but not edit or run them. Ask an
        Owner for the <strong>Run flows</strong> permission to start runs.
      </>
    )}
  </ReadOnlyBanner>
);

const FlowsEmpty = ({
  canManage,
  onCreate,
}: {
  canManage: boolean;
  onCreate: () => void;
}) => (
  <EmptyState
    action={
      canManage ? (
        <Button onClick={onCreate}>Create your first flow</Button>
      ) : undefined
    }
    description="Chain a trigger, data steps and Shopify actions — like tagging every order from a CSV whose total is over 1,000."
    icon={
      <span className="flex gap-1.5">
        <CategoryChip category="trigger" nodeType="trigger.manual" />
        <CategoryChip category="data" nodeType="data.parseCsv" />
        <CategoryChip category="action" nodeType="shopify.addTags" />
      </span>
    }
    iconTile={false}
    note={
      canManage
        ? undefined
        : "Only people who can manage flows can create them."
    }
    title="No flows yet"
  />
);

type FlowFilter = "ALL" | "ACTIVE" | "DRAFT" | "ARCHIVED";

const FLOW_FILTERS: { key: FlowFilter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "ACTIVE", label: "Active" },
  { key: "DRAFT", label: "Drafts" },
  { key: "ARCHIVED", label: "Archived" },
];

/** "All" leaves archived flows out, like the list always has. */
const matchesFilter = (flow: FlowListItem, filter: FlowFilter) =>
  filter === "ALL" ? flow.status !== "ARCHIVED" : flow.status === filter;

/** The list's state, kept out of the panel so it stays readable. */
const listState = (flows: FlowListItem[] | undefined, filter: FlowFilter) => {
  const all = flows ?? [];
  return {
    all,
    counts: Object.fromEntries(
      FLOW_FILTERS.map(({ key }) => [
        key,
        all.filter((flow) => matchesFilter(flow, key)).length,
      ])
    ) as Record<FlowFilter, number>,
    visible: all.filter((flow) => matchesFilter(flow, filter)),
  };
};

export function FlowsPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { organization } = useActiveOrganization();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const organizationId = organization?.id ?? null;
  const flows = useFlows(organizationId);
  const [name, setName] = useState("");
  const [renaming, setRenaming] = useState<FlowListItem | null>(null);
  const [filter, setFilter] = useState<FlowFilter>("ALL");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const canManage = can("flows:manage");
  const canRun = can("flows:run");

  // "New flow" elsewhere in the app lands here with the name field focused.
  useEffect(() => {
    if (searchParams.get("new") && canManage) {
      nameInput.current?.focus();
    }
  }, [canManage, searchParams]);

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.flows(organizationId),
    });

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!organizationId) {
      return;
    }
    setCreateError(null);
    setIsCreating(true);
    const flowName = name.trim() || "Untitled flow";
    try {
      const { data } = await notifyAction(
        apiClient.flows.create({
          name: flowName,
          organizationId,
        }),
        {
          error: "Could not create the flow",
          loading: "Creating flow…",
          success: "Flow created",
        }
      );
      router.push(`/flows/${data.flow.id}`);
    } catch (cause) {
      setCreateError(getApiErrorMessage(cause, "Could not create the flow."));
      setIsCreating(false);
    }
  };

  const setStatus = async (
    flow: FlowListItem,
    status: "ACTIVE" | "ARCHIVED"
  ) => {
    try {
      await notifyAction(apiClient.flows.update({ flowId: flow.id, status }), {
        error: "Could not update the flow",
        loading: status === "ARCHIVED" ? "Archiving flow…" : "Restoring flow…",
        success: status === "ARCHIVED" ? "Flow archived" : "Flow restored",
      });
      await refresh();
    } catch {
      // The action toast reports the error.
    }
  };

  const { all, counts, visible } = listState(flows.data, filter);
  const isLoading = flows.isLoading || permissionsLoading;

  return (
    <>
      <PageHeader
        actions={
          canManage ? (
            <form className="flex gap-2" onSubmit={create}>
              <Input
                aria-label="Flow name"
                className="w-[240px]"
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                placeholder="Name for a new flow"
                ref={nameInput}
                value={name}
              />
              <Button disabled={isCreating} type="submit">
                <Plus />
                {isCreating ? "Creating…" : "Create flow"}
              </Button>
            </form>
          ) : null
        }
        description="Automations that run against a connected store, one item at a time, with a full per-step trace."
        title="Flows"
      />

      {permissionsLoading || canManage ? null : (
        <FlowsReadOnlyBanner canRun={canRun} />
      )}

      {createError ? (
        <ErrorAlert message={createError} title="Couldn't create the flow." />
      ) : null}
      {flows.isError ? (
        <ErrorAlert
          message="Running flows are not affected."
          onRetry={() =>
            notifyAction(flows.refetch({ throwOnError: true }), {
              error: "Could not load flows",
              loading: "Refreshing flows…",
              success: "Flows refreshed",
            })
          }
          title="Couldn't load flows."
        />
      ) : null}

      {!(isLoading || flows.isError) && all.length === 0 ? (
        <FlowsEmpty
          canManage={canManage}
          onCreate={() => nameInput.current?.focus()}
        />
      ) : null}

      {flows.isError || isLoading || all.length === 0 ? null : (
        <NavTabs
          aria-label="Flow status"
          tabs={FLOW_FILTERS.map(({ key, label }) => ({
            count: counts[key],
            current: filter === key,
            key,
            label,
            onSelect: () => setFilter(key),
          }))}
        />
      )}

      {flows.isError || (!isLoading && all.length === 0) ? null : (
        <FlowTable
          canManage={canManage}
          flows={visible}
          isLoading={isLoading}
          onRename={setRenaming}
          onSetStatus={setStatus}
        />
      )}

      {!isLoading && all.length > 0 && visible.length === 0 ? (
        <p className="text-muted-foreground py-6 text-center text-sm">
          No{" "}
          {FLOW_FILTERS.find(({ key }) => key === filter)?.label.toLowerCase()}{" "}
          flows.
        </p>
      ) : null}

      <RenameDialog
        flow={renaming}
        onClose={() => setRenaming(null)}
        onRenamed={refresh}
      />
    </>
  );
}
