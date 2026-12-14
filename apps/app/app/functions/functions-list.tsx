"use client";

import { getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  CardChevron,
  CardList,
  ChevronRight,
  cn,
  KeyRound,
  PageFrame,
  PageTitle,
  Plus,
  ReadOnlyBanner,
  ShellHeader,
  SquareCode,
  StateCard,
  TriangleAlert,
  usePhone,
} from "@repo/design-system";
import { RUNTIME_LABELS } from "@repo/functions/definition";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { formatRelative } from "../lib/format";
import { usePermissions } from "../lib/permissions";
import {
  type FunctionListItem,
  useFunctions,
  useFunctionsStatus,
} from "../lib/queries";
import { GlobalSettingsDrawer } from "./global-settings-drawer";
import { NewFunctionDrawer } from "./new-function-drawer";
import { FunctionsNotEnabled, RunnerUnreachable } from "./not-enabled";

// Below 1280px the "updated" column goes.
const GRID =
  "grid grid-cols-[minmax(0,2fr)_170px_minmax(0,1.3fr)_minmax(0,1fr)_60px] gap-3 max-xl:grid-cols-[minmax(0,2fr)_auto_minmax(0,1.3fr)_24px]";

const DESCRIPTION =
  "Write a script with a main function, fill in its parameters and run it — like checking an API response or fixing a batch of records.";

const CRUMBS = [{ label: "Automation" }, { label: "Functions" }];

type Tone = "ok" | "err" | "live" | "none";

const TONES: Record<Tone, { dot: string; text: string }> = {
  err: { dot: "bg-wz-red", text: "text-wz-red-3" },
  live: { dot: "bg-wz-accent wz-pulse", text: "text-wz-fg-3" },
  none: { dot: "bg-wz-faint", text: "text-wz-fg-4" },
  ok: { dot: "bg-wz-green", text: "text-wz-fg-3" },
};

/** "Exit 0 · 1 h ago", "Running", or "Never run". */
export const lastRunLine = (
  run: FunctionListItem["lastRun"]
): { text: string; tone: Tone } => {
  if (!run) {
    return { text: "Never run", tone: "none" };
  }
  const when = formatRelative(run.createdAt);
  switch (run.status) {
    case "QUEUED":
      return { text: "Queued", tone: "live" };
    case "RUNNING":
      return { text: "Running", tone: "live" };
    case "CANCELED":
      return { text: `Canceled · ${when}`, tone: "none" };
    default: {
      const failed = run.status !== "SUCCEEDED";
      let exit = `Exit ${run.exitCode}`;
      if (run.exitCode === null) {
        exit = failed ? "Failed" : "Succeeded";
      }
      return { text: `${exit} · ${when}`, tone: failed ? "err" : "ok" };
    }
  }
};

const updatedLine = (fn: FunctionListItem) => {
  const when = formatRelative(fn.updatedAt);
  return fn.updatedByName ? `${fn.updatedByName} · ${when}` : when;
};

const FunctionRow = ({ fn }: { fn: FunctionListItem }) => {
  const last = lastRunLine(fn.lastRun);
  const tone = TONES[last.tone];
  return (
    <Link
      className={cn(
        GRID,
        "border-wz-line-1 text-wz-fg hover:bg-wz-hover focus-visible:ring-wz-accent min-h-14 items-center border-t px-4 no-underline outline-none focus-visible:ring-2 focus-visible:ring-inset"
      )}
      data-testid={`function-row-${fn.id}`}
      href={`/functions/${fn.id}`}
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-mono text-[13px] font-medium">
          {fn.name}
        </span>
        <span className="text-wz-fg-4 truncate text-[12.5px]">
          {fn.description || "No description"}
        </span>
      </span>
      <span>
        <span className="bg-wz-raised text-wz-fg-3 inline-flex h-5 items-center rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap">
          {RUNTIME_LABELS[fn.runtime]}
        </span>
      </span>
      <span
        className={cn("flex min-w-0 items-center gap-2 text-[13px]", tone.text)}
      >
        <span className={cn("size-[7px] flex-none rounded-full", tone.dot)} />
        <span className="truncate">{last.text}</span>
      </span>
      <span className="text-wz-fg-4 truncate text-[13px] max-xl:hidden">
        {updatedLine(fn)}
      </span>
      <span className="text-wz-fg-4 flex justify-end [&_svg]:size-4">
        <ChevronRight aria-hidden="true" />
      </span>
    </Link>
  );
};

const FunctionsReadOnlyBanner = ({ canRun }: { canRun: boolean }) => (
  <ReadOnlyBanner>
    {canRun ? (
      <>
        You can run functions, but only people with the{" "}
        <strong>Create and edit functions</strong> permission can create or edit
        them.
      </>
    ) : (
      <>
        You can view functions and their runs, but not edit or run them. Ask an
        Owner for the <strong>Run functions</strong> permission to start runs.
      </>
    )}
  </ReadOnlyBanner>
);

const Body = ({
  all,
  canManage,
  error,
  isLoading,
  onCreate,
  onRetry,
}: {
  all: FunctionListItem[];
  canManage: boolean;
  error: unknown;
  isLoading: boolean;
  onCreate: () => void;
  onRetry: () => void;
}): ReactNode => {
  if (error) {
    return (
      <StateCard
        actions={
          <Button onClick={onRetry} variant="secondary">
            Try again
          </Button>
        }
        icon={<TriangleAlert />}
        title="Couldn't load functions"
      >
        {getApiErrorMessage(error, "Runs in progress are not affected.")}
      </StateCard>
    );
  }
  if (isLoading) {
    return (
      <p className="text-wz-fg-4" role="status">
        Loading functions…
      </p>
    );
  }
  if (all.length === 0) {
    return (
      <StateCard
        actions={
          canManage ? (
            <Button onClick={onCreate}>
              <Plus aria-hidden="true" />
              Create your first function
            </Button>
          ) : null
        }
        icon={<SquareCode />}
        title="No functions yet"
      >
        {canManage
          ? DESCRIPTION
          : `${DESCRIPTION} Only people who can manage functions can create them.`}
      </StateCard>
    );
  }
  return <FunctionsTable all={all} />;
};

/** A function on phones: name, description, runtime and last run. */
const FunctionCard = ({ fn }: { fn: FunctionListItem }) => {
  const last = lastRunLine(fn.lastRun);
  const tone = TONES[last.tone];
  return (
    <li>
      <Link
        className="border-wz-line-2 text-wz-fg flex items-start gap-2.5 rounded-[12px] border py-3 pr-2 pl-3 no-underline"
        data-testid={`function-row-${fn.id}`}
        href={`/functions/${fn.id}`}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate font-mono text-[13.5px] font-medium">
            {fn.name}
          </span>
          <span className="text-wz-fg-3 text-[13px]">
            {fn.description || "No description"}
          </span>
          <span className="text-wz-fg-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px]">
            {RUNTIME_LABELS[fn.runtime]}
            <span className={cn("inline-flex items-center gap-1.5", tone.text)}>
              <span
                className={cn("size-1.5 flex-none rounded-full", tone.dot)}
              />
              {last.text}
            </span>
          </span>
        </span>
        <CardChevron className="mt-0.5" />
      </Link>
    </li>
  );
};

const FunctionsTable = ({ all }: { all: FunctionListItem[] }) => {
  const phone = usePhone();
  if (phone) {
    return (
      <CardList aria-label="Functions">
        {all.map((fn) => (
          <FunctionCard fn={fn} key={fn.id} />
        ))}
      </CardList>
    );
  }
  return (
    <section
      aria-label="Functions"
      className="bg-wz-panel border-wz-line-2 overflow-hidden rounded-[12px] border"
    >
      <div className={cn(GRID, "text-wz-fg-4 px-4 py-2.5 text-[12px]")}>
        <span>Function</span>
        <span>Runtime</span>
        <span>Last run</span>
        <span className="max-xl:hidden">Updated</span>
        <span />
      </div>
      {all.map((fn) => (
        <FunctionRow fn={fn} key={fn.id} />
      ))}
    </section>
  );
};

export function FunctionsList() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { organization } = useActiveOrganization();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const organizationId = organization?.id ?? null;
  const status = useFunctionsStatus(organizationId);
  const functions = useFunctions(organizationId);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const canManage = can("functions:manage");
  const canRun = can("functions:run");
  const isEnabled = status.data?.enabled ?? true;

  // "Create a function" elsewhere in the app lands here with the drawer open.
  useEffect(() => {
    if (searchParams.get("new") && canManage && isEnabled) {
      setIsCreateOpen(true);
      router.replace(pathname);
    }
  }, [canManage, isEnabled, pathname, router, searchParams]);

  const all = functions.data ?? [];

  if (status.data && !status.data.enabled) {
    return (
      <PageFrame>
        <ShellHeader crumbs={CRUMBS} />
        <PageTitle description={DESCRIPTION} title="Functions" />
        <FunctionsNotEnabled />
      </PageFrame>
    );
  }

  return (
    <>
      <ShellHeader
        actions={
          organizationId ? (
            <Button
              className="h-8 max-sm:hidden"
              data-wide-only=""
              onClick={() => setIsSettingsOpen(true)}
              variant="secondary"
            >
              <KeyRound aria-hidden="true" />
              Global variables
            </Button>
          ) : null
        }
        crumbs={CRUMBS}
      />
      <PageFrame>
        <PageTitle
          actions={
            <>
              {/* Phones open the variables here; the header bar stays hidden. */}
              {organizationId ? (
                <Button
                  aria-label="Global variables"
                  className="sm:hidden"
                  onClick={() => setIsSettingsOpen(true)}
                  size="icon"
                  variant="secondary"
                >
                  <KeyRound aria-hidden="true" />
                </Button>
              ) : null}
              {canManage ? (
                <Button className="h-8" onClick={() => setIsCreateOpen(true)}>
                  <Plus aria-hidden="true" />
                  New function
                </Button>
              ) : null}
            </>
          }
          description={DESCRIPTION}
          title="Functions"
        />
        {permissionsLoading || canManage ? null : (
          <FunctionsReadOnlyBanner canRun={canRun} />
        )}
        {status.data?.enabled && !status.data.reachable ? (
          <RunnerUnreachable />
        ) : null}
        <Body
          all={all}
          canManage={canManage}
          error={functions.isError ? functions.error : null}
          isLoading={functions.isPending || permissionsLoading}
          onCreate={() => setIsCreateOpen(true)}
          onRetry={() => functions.refetch()}
        />
      </PageFrame>
      {organizationId ? (
        <GlobalSettingsDrawer
          canManage={canManage}
          onOpenChange={setIsSettingsOpen}
          open={isSettingsOpen}
          organizationId={organizationId}
        />
      ) : null}
      <NewFunctionDrawer
        existingNames={all.map((fn) => fn.name)}
        onOpenChange={setIsCreateOpen}
        open={isCreateOpen}
        organizationId={organizationId}
      />
    </>
  );
}
