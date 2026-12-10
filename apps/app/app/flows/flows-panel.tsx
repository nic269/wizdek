"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Archive,
  Button,
  CardChevron,
  CardList,
  cn,
  Ellipsis,
  Input,
  ListCard,
  LoaderCircle,
  PageFrame,
  PageTitle,
  PencilLine,
  Plus,
  RotateCcw,
  SegmentedControl,
  StateCard,
  TriangleAlert,
  toast,
  usePhone,
  Workflow,
} from "@repo/design-system";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@repo/design-system/components/ui/dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { usePermissions } from "../lib/permissions";
import { type FlowListItem, queryKeys, useFlows } from "../lib/queries";
import {
  type FlowState,
  flowState,
  flowStateLabel,
  type LastRunTone,
  lastRunLine,
  stepsLabel,
  triggerLine,
  updatedLine,
} from "./flow-labels";
import { nodeIcon } from "./node-visuals";

// Wide enough that no column is crushed. Below 1280px the "updated" column
// goes and the list fits; phones show cards instead.
const GRID =
  "grid grid-cols-[minmax(0,2.2fr)_150px_minmax(0,1.5fr)_minmax(0,1.1fr)_120px] gap-3 xl:min-w-[760px] max-xl:grid-cols-[minmax(0,2fr)_auto_minmax(0,1.3fr)_auto]";
const FLASH_MS = 1600;

type Filter = "ALL" | FlowState;

const FILTERS: { label: string; value: Filter }[] = [
  { label: "All", value: "ALL" },
  { label: "Active", value: "ACTIVE" },
  { label: "Drafts", value: "DRAFT" },
  { label: "Archived", value: "ARCHIVED" },
];

/** "All" leaves archived flows out. */
const matches = (flow: FlowListItem, filter: Filter) =>
  filter === "ALL"
    ? flowState(flow) !== "ARCHIVED"
    : flowState(flow) === filter;

const STATE_PILLS: Record<FlowState, { dot: string; pill: string }> = {
  ACTIVE: {
    dot: "bg-wz-green",
    pill: "text-wz-green-2 bg-[color-mix(in_srgb,var(--wz-green)_10%,transparent)]",
  },
  ARCHIVED: { dot: "bg-wz-faint", pill: "text-wz-fg-4 bg-wz-subtle" },
  DRAFT: { dot: "bg-wz-dim", pill: "text-wz-fg-3 bg-wz-raised" },
};

const LAST_RUN_TONES: Record<LastRunTone, { dot: string; text: string }> = {
  accent: { dot: "bg-wz-accent", text: "text-wz-accent-3" },
  green: { dot: "bg-wz-green", text: "text-wz-fg-3" },
  neutral: { dot: "bg-wz-dim", text: "text-wz-fg-4" },
  none: { dot: "bg-wz-faint", text: "text-wz-fg-4" },
  red: { dot: "bg-wz-red", text: "text-wz-red-3" },
};

/** Lights one row for a moment, after it was created, renamed or moved. */
const useFlash = () => {
  const [flash, setFlash] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    },
    []
  );
  return {
    flash,
    light: (id: string) => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
      setFlash(id);
      timer.current = setTimeout(() => setFlash(null), FLASH_MS);
    },
  };
};

const TitleBlock = ({ action }: { action: ReactNode }) => (
  <PageTitle
    actions={action}
    description="Automations that run against a connected store, one item at a time, with a full per-step trace."
    title="Flows"
  />
);

function NewFlow({
  onCreated,
  onOpenChange,
  open,
}: {
  onCreated: (flow: { id: string }) => Promise<void>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const { organization } = useActiveOrganization();
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const setOpen = onOpenChange;

  if (!open) {
    return (
      <Button
        className="h-8"
        onClick={() => {
          setName("");
          setTried(false);
          setOpen(true);
        }}
      >
        <Plus aria-hidden="true" />
        New flow
      </Button>
    );
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!(name.trim() && organization) || busy) {
      return;
    }
    setBusy(true);
    try {
      const { data } = await apiClient.flows.create({
        name: name.trim(),
        organizationId: organization.id,
      });
      await onCreated(data.flow);
      setOpen(false);
      setName("");
    } catch (cause) {
      toast.error("Couldn't create the flow", {
        description: getApiErrorMessage(cause, "Try again."),
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="wz-up flex items-center gap-1.5" onSubmit={submit}>
      <Input
        aria-invalid={tried && !name.trim()}
        aria-label="Name for a new flow"
        autoFocus
        className="h-8 w-[220px]"
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        placeholder="Flow name"
        value={name}
      />
      <Button
        className="h-8"
        onClick={() => setOpen(false)}
        type="button"
        variant="secondary"
      >
        Cancel
      </Button>
      <Button aria-busy={busy} className="h-8 min-w-24" type="submit">
        <span className="wz-swap gap-1.5" key={String(busy)}>
          {busy ? (
            <>
              <LoaderCircle aria-hidden="true" className="animate-spin" />
              Creating…
            </>
          ) : (
            "Create"
          )}
        </span>
      </Button>
    </form>
  );
}

function RenameField({
  flow,
  onDone,
}: {
  flow: FlowListItem;
  onDone: (renamed: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { organization } = useActiveOrganization();
  const [name, setName] = useState(flow.name);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = name.trim();
    if (!next || next === flow.name) {
      onDone(false);
      return;
    }
    setBusy(true);
    try {
      await apiClient.flows.update({ flowId: flow.id, name: next });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.flows(organization?.id ?? null),
      });
      onDone(true);
    } catch (cause) {
      toast.error(`Couldn't rename ${flow.name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
      setBusy(false);
    }
  };
  return (
    <form className="flex items-center gap-1.5 py-3" onSubmit={submit}>
      <Input
        aria-label="Rename flow"
        autoFocus
        className="h-8 min-w-0 flex-1"
        disabled={busy}
        maxLength={120}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            onDone(false);
          }
        }}
        value={name}
      />
      <Button
        className="h-[30px] px-2"
        onClick={() => onDone(false)}
        type="button"
        variant="secondary"
      >
        Cancel
      </Button>
      <Button aria-busy={busy} className="h-[30px] px-2.5" type="submit">
        Rename
      </Button>
    </form>
  );
}

const MENU_ITEM = "h-[34px] gap-2.5 rounded-[8px] px-2.5 text-[13px]";

function FlowRow({
  canManage,
  flash,
  flow,
  onArchive,
  onRenamed,
  onRestore,
  phone,
}: {
  canManage: boolean;
  flash: boolean;
  flow: FlowListItem;
  onArchive: () => void;
  onRenamed: () => void;
  onRestore: () => void;
  /** Phones show the flow as a card that opens it. */
  phone: boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  const state = flowState(flow);
  const pill = STATE_PILLS[state];
  const last = lastRunLine(flow);
  const tone = LAST_RUN_TONES[last.tone];
  const rename = (
    <RenameField
      flow={flow}
      onDone={(renamed) => {
        setRenaming(false);
        if (renamed) {
          onRenamed();
        }
      }}
    />
  );
  const icon = (
    <span className="bg-wz-raised border-wz-border text-wz-accent-3 grid size-[30px] flex-none place-items-center rounded-[8px] border max-sm:size-8 [&_svg]:size-[15px]">
      {nodeIcon(flow.triggerType ?? "trigger.manual")}
    </span>
  );
  const name = (
    <span className="flex min-w-0 flex-col">
      <span className="truncate font-medium">{flow.name}</span>
      <span className="text-wz-fg-4 truncate text-[12.5px]">
        {triggerLine(flow)} · {stepsLabel(flow)}
      </span>
    </span>
  );
  const statePill = (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-[5px] rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap",
        pill.pill
      )}
    >
      <span className={cn("size-1.5 rounded-full", pill.dot)} />
      {flowStateLabel(flow)}
    </span>
  );
  const lastRun = (
    <span
      className={cn("flex min-w-0 items-center gap-2 text-[13px]", tone.text)}
    >
      <span
        className={cn(
          "size-[7px] flex-none rounded-full",
          tone.dot,
          last.pulse && "wz-pulse"
        )}
      />
      <span className="truncate">{last.text}</span>
    </span>
  );
  const menu = canManage ? (
    <FlowMenu
      archived={state === "ARCHIVED"}
      flow={flow}
      onArchive={onArchive}
      onRename={() => setRenaming(true)}
      onRestore={onRestore}
    />
  ) : null;
  if (phone) {
    return (
      <ListCard
        className={cn(
          "gap-2 py-3 pr-2 pl-3",
          state === "ARCHIVED" && "opacity-70",
          flash && "wz-flash"
        )}
        data-testid={`flow-row-${flow.id}`}
      >
        {renaming ? (
          rename
        ) : (
          <span className="flex items-center gap-2.5">
            <Link
              className="text-wz-fg flex min-w-0 flex-1 items-center gap-2.5 no-underline"
              href={`/flows/${flow.id}`}
            >
              {icon}
              {name}
            </Link>
            {menu ?? <CardChevron />}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 pl-[42px] text-[12.5px]">
          {statePill}
          {lastRun}
        </span>
        <span className="text-wz-fg-4 truncate pl-[42px] text-[12px]">
          {updatedLine(flow)}
        </span>
      </ListCard>
    );
  }
  return (
    <div
      className={cn(
        GRID,
        "border-wz-line-1 min-h-[58px] items-center border-t px-4",
        state === "ARCHIVED" && "opacity-70",
        flash && "wz-flash"
      )}
      data-testid={`flow-row-${flow.id}`}
    >
      {renaming ? (
        rename
      ) : (
        <Link
          className="text-wz-fg hover:bg-wz-hover focus-visible:ring-wz-accent -ml-2 flex min-w-0 items-center gap-3 rounded-[8px] px-2 py-1.5 no-underline outline-none focus-visible:ring-2"
          href={`/flows/${flow.id}`}
        >
          {icon}
          {name}
        </Link>
      )}
      <span>{statePill}</span>
      {lastRun}
      <span className="text-wz-fg-4 truncate text-[13px] max-xl:hidden">
        {updatedLine(flow)}
      </span>
      <span className="flex justify-end gap-1.5">
        <Button
          aria-label={`Runs of ${flow.name}`}
          nativeButton={false}
          render={<Link href={`/flows/${flow.id}/runs`} />}
          size="sm"
          variant="secondary"
        >
          Runs
        </Button>
        {menu}
      </span>
    </div>
  );
}

/** Rename, and archive or restore, behind a "more" button. */
const FlowMenu = ({
  archived,
  flow,
  onArchive,
  onRename,
  onRestore,
}: {
  archived: boolean;
  flow: FlowListItem;
  onArchive: () => void;
  onRename: () => void;
  onRestore: () => void;
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger
      render={
        <Button
          aria-label={`More actions for ${flow.name}`}
          className="flex-none"
          size="icon-sm"
          variant="ghost"
        />
      }
    >
      <Ellipsis aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuContent
      align="end"
      className="bg-wz-raised border-wz-border w-[180px] rounded-[12px] border p-1 shadow-[0_16px_40px_color-mix(in_srgb,var(--wz-shadow)_50%,transparent)]"
    >
      <DropdownMenuItem className={MENU_ITEM} onClick={onRename}>
        <PencilLine aria-hidden="true" />
        Rename
      </DropdownMenuItem>
      {archived ? (
        <DropdownMenuItem className={MENU_ITEM} onClick={onRestore}>
          <RotateCcw aria-hidden="true" />
          Restore
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem
          className={cn(MENU_ITEM, "text-wz-red-3 focus:text-wz-red-3")}
          onClick={onArchive}
        >
          <Archive aria-hidden="true" />
          Archive
        </DropdownMenuItem>
      )}
    </DropdownMenuContent>
  </DropdownMenu>
);

/** The flows: cards on phones, a table elsewhere. */
const FlowsList = ({
  canManage,
  emptyText,
  flash,
  flows,
  onArchive,
  onRenamed,
  onRestore,
}: {
  canManage: boolean;
  emptyText: string;
  flash: string | null;
  flows: readonly FlowListItem[];
  onArchive: (flow: FlowListItem) => void;
  onRenamed: (flow: FlowListItem) => void;
  onRestore: (flow: FlowListItem) => void;
}) => {
  const phone = usePhone();
  const rows = flows.map((flow) => (
    <FlowRow
      canManage={canManage}
      flash={flash === flow.id}
      flow={flow}
      key={flow.id}
      onArchive={() => onArchive(flow)}
      onRenamed={() => onRenamed(flow)}
      onRestore={() => onRestore(flow)}
      phone={phone}
    />
  ));
  if (phone) {
    return flows.length === 0 ? (
      <section aria-label="Flows">
        <p className="text-wz-fg-4 m-0 py-6 text-center text-[13px]">
          {emptyText}
        </p>
      </section>
    ) : (
      <CardList aria-label="Flows">{rows}</CardList>
    );
  }
  return (
    <section
      aria-label="Flows"
      className="bg-wz-panel border-wz-line-2 relative overflow-x-auto rounded-[12px] border"
    >
      <div className={cn(GRID, "text-wz-fg-4 px-4 py-2.5 text-[12px]")}>
        <span>Flow</span>
        <span>Status</span>
        <span>Last run</span>
        <span className="max-xl:hidden">Updated</span>
        <span />
      </div>
      {rows}
      {flows.length === 0 ? (
        <div className="border-wz-line-1 text-wz-fg-4 border-t px-4 py-[18px]">
          {emptyText}
        </div>
      ) : null}
    </section>
  );
};

const Frame = ({ children }: { children: ReactNode }) => (
  <PageFrame>{children}</PageFrame>
);

export function FlowsPanel() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { organization } = useActiveOrganization();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const organizationId = organization?.id ?? null;
  const flows = useFlows(organizationId);
  const [filter, setFilter] = useState<Filter>("ALL");
  const router = useRouter();
  const pathname = usePathname();
  const [creating, setCreating] = useState(false);
  const { flash, light } = useFlash();
  const canManage = can("flows:manage");
  // "New flow" elsewhere in the app, the sidebar included, lands here with
  // ?new=1, even while this page is already open.
  useEffect(() => {
    if (searchParams.get("new") && canManage) {
      setCreating(true);
      router.replace(pathname);
    }
  }, [canManage, pathname, router, searchParams]);
  const all = flows.data ?? [];

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.flows(organizationId),
    });

  const setStatus = async (
    flow: FlowListItem,
    status: FlowListItem["status"]
  ) => {
    try {
      await apiClient.flows.update({ flowId: flow.id, status });
      await refresh();
      return true;
    } catch (cause) {
      toast.error(`Couldn't update ${flow.name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
      return false;
    }
  };

  const archive = async (flow: FlowListItem) => {
    const previous = flow.status;
    if (!(await setStatus(flow, "ARCHIVED"))) {
      return;
    }
    const running =
      flow.lastRun?.status === "RUNNING" || flow.lastRun?.status === "QUEUED";
    toast(`${flow.name} archived`, {
      action: {
        label: "Undo",
        onClick: () => {
          setStatus(flow, previous).catch(() => undefined);
        },
      },
      description: running
        ? "The run in progress keeps going. No new runs start."
        : "It no longer runs on any store.",
    });
  };

  const restore = async (flow: FlowListItem) => {
    if (!(await setStatus(flow, "DRAFT"))) {
      return;
    }
    const restored = { ...flow, status: "DRAFT" as const };
    if (filter !== "ARCHIVED") {
      light(flow.id);
      return;
    }
    const where = flowState(restored) === "ACTIVE" ? "Active" : "Drafts";
    toast(`${flow.name} restored`, {
      action: {
        label: "Show",
        onClick: () => {
          setFilter(where === "Active" ? "ACTIVE" : "DRAFT");
          light(flow.id);
        },
      },
      description:
        where === "Active"
          ? "It's back under Active and runs on its stores again."
          : "It's a draft again under Drafts. Activate it to run it on a store.",
    });
  };

  const counts = Object.fromEntries(
    FILTERS.map(({ value }) => [
      value,
      all.filter((flow) => matches(flow, value)).length,
    ])
  ) as Record<Filter, number>;
  const shown = all.filter((flow) => matches(flow, filter));

  const title = (
    <TitleBlock
      action={
        canManage ? (
          <NewFlow
            onCreated={async (created) => {
              await refresh();
              if (filter === "ACTIVE" || filter === "ARCHIVED") {
                setFilter("ALL");
              }
              light(created.id);
            }}
            onOpenChange={setCreating}
            open={creating}
          />
        ) : null
      }
    />
  );

  if (flows.isError) {
    return (
      <Frame>
        {title}
        <StateCard
          actions={
            <Button onClick={() => flows.refetch()} variant="secondary">
              Try again
            </Button>
          }
          icon={<TriangleAlert />}
          title="Couldn't load flows"
        >
          {getApiErrorMessage(flows.error, "Running flows are not affected.")}
        </StateCard>
      </Frame>
    );
  }
  if (flows.isPending || permissionsLoading) {
    return (
      <Frame>
        {title}
        <p className="text-wz-fg-4" role="status">
          Loading flows…
        </p>
      </Frame>
    );
  }
  if (all.length === 0) {
    return (
      <Frame>
        {title}
        <StateCard
          actions={
            canManage ? (
              <Button onClick={() => setCreating(true)}>
                <Plus aria-hidden="true" />
                Create your first flow
              </Button>
            ) : null
          }
          icon={<Workflow />}
          title="No flows yet"
        >
          Chain a trigger, data steps and Shopify actions — like tagging every
          order from a CSV whose total is over 1,000.
        </StateCard>
      </Frame>
    );
  }

  return (
    <Frame>
      {title}
      <div className="flex items-center gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
        <SegmentedControl
          aria-label="Flow status"
          onValueChange={setFilter}
          options={FILTERS.map(({ label, value }) => ({
            count: counts[value],
            label,
            value,
          }))}
          value={filter}
        />
        <span className="flex-1 max-sm:hidden" />
        <span className="text-wz-fg-4 text-[13px] max-sm:text-[12px]">
          Running flows keep running when you archive them.
        </span>
      </div>
      <FlowsList
        canManage={canManage}
        emptyText={
          filter === "ARCHIVED"
            ? "No archived flows."
            : "No flows in this view."
        }
        flash={flash}
        flows={shown}
        onArchive={(flow) => {
          archive(flow).catch(() => undefined);
        }}
        onRenamed={(flow) => light(flow.id)}
        onRestore={(flow) => {
          restore(flow).catch(() => undefined);
        }}
      />
    </Frame>
  );
}
