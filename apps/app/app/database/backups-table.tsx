"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  CardCheck,
  CardList,
  Check,
  cn,
  Download,
  InlineDelete,
  ListCard,
  LoaderCircle,
  SelectModeButton,
  toast,
  usePhone,
} from "@repo/design-system";
import { Checkbox } from "@repo/design-system/components/ui/checkbox";
import { type ReactNode, useEffect, useState } from "react";
import { formatBytes, formatDuration, formatWhen } from "../lib/format";
import {
  backupDownloadPath,
  type DatabaseBackup,
  isBackupActive,
} from "./database-labels";

// Below 1280px the duration moves under the size.
const GRID =
  "grid items-center gap-4 pr-3 pl-4 grid-cols-[18px_minmax(170px,1.3fr)_minmax(170px,1.6fr)_90px_80px_120px] max-xl:grid-cols-[18px_minmax(0,1.2fr)_minmax(0,1.5fr)_80px_auto] max-xl:gap-3";

/** Re-renders every second while something on screen is still running. */
export const useTick = (active: boolean) => {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) {
      return;
    }
    const timer = window.setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
};

interface StatusLook {
  dot: string;
  label: ReactNode;
  labelClass: string;
  note: string;
  noteClass: string;
  pulse: boolean;
}

const statusLook = (backup: DatabaseBackup): StatusLook => {
  switch (backup.status) {
    case "COMPLETED":
      return {
        dot: "var(--wz-green)",
        label: "Completed",
        labelClass: "text-wz-fg",
        // The recorded version already names the tool.
        note: `${backup.toolVersion ?? "pg_dump"} · custom format`,
        noteClass: "text-wz-fg-4",
        pulse: false,
      };
    case "FAILED":
      return {
        dot: "var(--wz-red)",
        label: "Failed",
        labelClass: "text-wz-red-3",
        note: backup.error ?? "No reason was recorded.",
        noteClass: "text-wz-red-3",
        pulse: false,
      };
    case "RUNNING":
      return {
        dot: "var(--wz-accent)",
        label: <span className="wz-shine">Backing up…</span>,
        labelClass: "text-wz-accent-3",
        note: `Running for ${formatDuration(backup.startedAt ?? backup.createdAt)}`,
        noteClass: "text-wz-fg-4",
        pulse: true,
      };
    default:
      return {
        dot: "var(--wz-accent)",
        label: "Waiting to start",
        labelClass: "text-wz-accent-3",
        note: "Queued",
        noteClass: "text-wz-fg-4",
        pulse: true,
      };
  }
};

const StatusCell = ({ backup }: { backup: DatabaseBackup }) => {
  const look = statusLook(backup);
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span
        className={cn("flex items-center gap-2 text-[13px]", look.labelClass)}
      >
        <span
          aria-hidden="true"
          className={cn(
            "size-2 flex-none rounded-full",
            look.pulse && "animate-pulse"
          )}
          style={{ background: look.dot }}
        />
        {look.label}
      </span>
      <span className={cn("text-[12px] break-words", look.noteClass)}>
        {look.note}
      </span>
    </div>
  );
};

/** How long the link shows it is preparing, then that the file is on its way. */
const PREPARING_MS = 1200;
const STARTED_MS = 1600;

/**
 * Downloads one backup through the browser. The page can't see the
 * download's progress, so the link shows a short "preparing" spinner with
 * the file's size, then a tick, and the browser's own bar takes over.
 */
const DownloadLink = ({
  backup,
  when,
}: {
  backup: DatabaseBackup;
  when: string;
}) => {
  const [phase, setPhase] = useState<"idle" | "preparing" | "started">("idle");
  useEffect(() => {
    if (phase === "idle") {
      return;
    }
    const timer = window.setTimeout(
      () => setPhase(phase === "preparing" ? "started" : "idle"),
      phase === "preparing" ? PREPARING_MS : STARTED_MS
    );
    return () => window.clearTimeout(timer);
  }, [phase]);
  const size = formatBytes(backup.sizeBytes);
  let content: ReactNode = (
    <>
      <Download aria-hidden="true" />
      {/* Phones name the action; tooltips need a pointer. */}
      <span aria-hidden="true" className="text-[13px] sm:hidden">
        Download
      </span>
    </>
  );
  if (phase === "preparing") {
    content = (
      <>
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        {size}
      </>
    );
  } else if (phase === "started") {
    content = <Check aria-hidden="true" className="text-wz-green-2" />;
  }
  return (
    <a
      aria-busy={phase === "preparing"}
      aria-label={`Download backup from ${when}, ${size}`}
      className="wz-tip text-wz-fg-3 hover:bg-wz-active hover:text-wz-fg focus-visible:outline-wz-accent inline-flex h-[30px] min-w-[30px] items-center justify-center gap-1.5 rounded-[8px] px-[7px] text-[12px] whitespace-nowrap tabular-nums outline-none focus-visible:outline-2 focus-visible:outline-offset-2 max-xl:h-10 max-xl:min-w-10 max-sm:px-3 [&_svg]:size-[15px] [&_svg]:stroke-[1.75]"
      data-tip="Download"
      download
      href={backupDownloadPath(backup.id)}
      onClick={() => setPhase("preparing")}
    >
      <span className="wz-swap gap-1.5" key={phase}>
        {content}
      </span>
    </a>
  );
};

const RowActions = ({
  backup,
  canBackup,
  onDeleted,
  when,
}: {
  backup: DatabaseBackup;
  canBackup: boolean;
  onDeleted: (backup: DatabaseBackup) => void;
  when: string;
}) => {
  const [deleting, setDeleting] = useState(false);
  if (!canBackup) {
    return <span />;
  }
  const remove = async () => {
    setDeleting(true);
    try {
      await apiClient.databaseBackups.delete({ backupId: backup.id });
      toast.success("Backup deleted", { description: when });
      onDeleted(backup);
    } catch (cause) {
      toast.error("Couldn't delete the backup", {
        description: getApiErrorMessage(cause, "Try again."),
      });
      setDeleting(false);
    }
  };
  return (
    <div className="flex justify-end gap-1 max-sm:justify-start">
      {backup.status === "COMPLETED" && backup.fileName ? (
        <DownloadLink backup={backup} when={when} />
      ) : null}
      {deleting ? (
        <span className="grid size-[30px] place-items-center">
          <LoaderCircle
            aria-label="Deleting backup"
            className="text-wz-fg-3 size-4 animate-spin"
          />
        </span>
      ) : (
        <InlineDelete
          className="wz-tip-end h-[30px]"
          disabled={isBackupActive(backup.status)}
          label={`Delete backup from ${when}`}
          onConfirm={remove}
          phoneText="Delete"
          tooltip="Delete"
        />
      )}
    </div>
  );
};

const sizeOf = (backup: DatabaseBackup) =>
  backup.sizeBytes === null ? "—" : formatBytes(backup.sizeBytes);

const durationOf = (backup: DatabaseBackup) =>
  backup.startedAt && backup.completedAt
    ? formatDuration(backup.startedAt, backup.completedAt)
    : "—";

const BackupRow = ({
  backup,
  canBackup,
  fresh,
  onDeleted,
  onToggle,
  selected,
  showConnection,
}: {
  backup: DatabaseBackup;
  canBackup: boolean;
  fresh: boolean;
  onDeleted: (backup: DatabaseBackup) => void;
  onToggle: (backup: DatabaseBackup) => void;
  selected: boolean;
  showConnection: boolean;
}) => {
  const when = formatWhen(backup.startedAt ?? backup.createdAt);
  return (
    <tr
      className={cn(
        GRID,
        "border-wz-raised min-h-[58px] border-t py-2 transition-colors",
        selected && "bg-[color-mix(in_srgb,var(--wz-accent)_6%,transparent)]",
        fresh && "wz-flash"
      )}
      data-testid={`database-backup-${backup.id}`}
    >
      <td>
        {canBackup ? (
          <Checkbox
            aria-label={`Select backup from ${when}`}
            checked={selected}
            onCheckedChange={() => onToggle(backup)}
          />
        ) : null}
      </td>
      <td className="flex min-w-0 flex-col">
        <span suppressHydrationWarning>{when}</span>
        <span className="text-wz-fg-4 truncate text-[12px]">
          {showConnection ? `${backup.connectionName} · ` : "Manual · "}
          {backup.requestedByName ?? "someone"}
        </span>
      </td>
      <td className="min-w-0">
        <StatusCell backup={backup} />
      </td>
      <td className="text-wz-fg-3 flex flex-col text-[13px] tabular-nums">
        {sizeOf(backup)}
        <span className="text-wz-fg-4 text-[12px] xl:hidden">
          {durationOf(backup)}
        </span>
      </td>
      <td className="text-wz-fg-3 text-[13px] tabular-nums max-xl:hidden">
        {durationOf(backup)}
      </td>
      <td>
        <RowActions
          backup={backup}
          canBackup={canBackup}
          onDeleted={onDeleted}
          when={when}
        />
      </td>
    </tr>
  );
};

/**
 * A backup history: when, status, size and duration, with download and an
 * inline delete for those allowed to back up. Rows can be checked for the
 * selection dock.
 */
export function BackupsTable({
  backups,
  canBackup,
  empty,
  freshId,
  onDeleted,
  onToggle,
  onStartSelecting,
  onToggleAll,
  selected,
  selecting = false,
  showConnection = false,
  title,
}: {
  backups: readonly DatabaseBackup[];
  canBackup: boolean;
  /** Shown in place of rows when there are none. */
  empty?: ReactNode;
  /** A backup that just finished, flashed once. */
  freshId: string | null;
  onDeleted: (backup: DatabaseBackup) => void;
  onToggle: (backup: DatabaseBackup) => void;
  /** Phones only: shows the checkboxes, so cards can be picked for the dock. */
  onStartSelecting?: (() => void) | undefined;
  onToggleAll: () => void;
  selected: ReadonlySet<string>;
  /** Phones only: cards show checkboxes in place of their actions. */
  selecting?: boolean | undefined;
  /** Names the connection on each row, for backups listed outside it. */
  showConnection?: boolean | undefined;
  /** Phones only: a heading over the cards. */
  title?: string | undefined;
}) {
  useTick(backups.some((backup) => isBackupActive(backup.status)));
  const phone = usePhone();
  const chosen = backups.filter(({ id }) => selected.has(id)).length;
  if (phone) {
    const allChosen = backups.every(({ id }) => selected.has(id));
    const selectMode =
      canBackup && onStartSelecting && backups.length > 0 ? (
        <SelectModeButton
          onSelectAll={() => {
            if (!allChosen) {
              onToggleAll();
            }
          }}
          onStart={onStartSelecting}
          selecting={selecting}
        />
      ) : null;
    const toolbar =
      title || selectMode ? (
        <div className="flex min-h-8 items-center gap-2">
          {title ? (
            <h3 className="m-0 text-[15px] font-semibold">{title}</h3>
          ) : null}
          <span className="flex-1" />
          {selectMode}
        </div>
      ) : null;
    const list =
      backups.length === 0 ? (
        <section
          aria-label="Backups"
          className="border-wz-line-2 rounded-[12px] border"
        >
          {empty}
        </section>
      ) : (
        <CardList aria-label="Backups">
          {backups.map((backup) => (
            <BackupCard
              backup={backup}
              canBackup={canBackup}
              fresh={backup.id === freshId}
              key={backup.id}
              onDeleted={onDeleted}
              onToggle={onToggle}
              selected={selected.has(backup.id)}
              selecting={selecting}
              showConnection={showConnection}
            />
          ))}
        </CardList>
      );
    return toolbar ? (
      <div className="flex flex-col gap-2">
        {toolbar}
        {list}
      </div>
    ) : (
      list
    );
  }
  return (
    <div className="border-wz-line-2 relative overflow-x-auto rounded-[10px] border">
      <table className="block border-collapse text-left xl:min-w-[680px]">
        <thead className="block">
          <tr
            className={cn(
              GRID,
              "bg-wz-subtle text-wz-fg-4 h-10 text-[12px] [&_th]:font-normal"
            )}
          >
            <th scope="col">
              {canBackup ? (
                <Checkbox
                  aria-label="Select all backups"
                  checked={backups.length > 0 && chosen === backups.length}
                  disabled={backups.length === 0}
                  indeterminate={chosen > 0 && chosen < backups.length}
                  onCheckedChange={onToggleAll}
                />
              ) : null}
            </th>
            <th scope="col">Started</th>
            <th scope="col">Status</th>
            <th scope="col">Size</th>
            <th className="max-xl:hidden" scope="col">
              Duration
            </th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="block">
          {backups.map((backup) => (
            <BackupRow
              backup={backup}
              canBackup={canBackup}
              fresh={backup.id === freshId}
              key={backup.id}
              onDeleted={onDeleted}
              onToggle={onToggle}
              selected={selected.has(backup.id)}
              showConnection={showConnection}
            />
          ))}
        </tbody>
      </table>
      {backups.length === 0 ? (
        <div className="xl:min-w-[680px]">{empty}</div>
      ) : null}
    </div>
  );
}

/**
 * A backup on phones: when and size, who took it and how long it took, the
 * status note, then download and delete. In select mode a checkbox feeds the
 * dock in place of the actions.
 */
const BackupCard = ({
  backup,
  canBackup,
  fresh,
  onDeleted,
  onToggle,
  selected,
  selecting,
  showConnection,
}: {
  backup: DatabaseBackup;
  canBackup: boolean;
  fresh: boolean;
  onDeleted: (backup: DatabaseBackup) => void;
  onToggle: (backup: DatabaseBackup) => void;
  selected: boolean;
  selecting: boolean;
  showConnection: boolean;
}) => {
  const when = formatWhen(backup.startedAt ?? backup.createdAt);
  const look = statusLook(backup);
  return (
    <ListCard
      className={cn(fresh && "wz-flash")}
      data-testid={`database-backup-${backup.id}`}
      selected={selected}
    >
      <div className="flex items-start gap-2.5">
        {canBackup && selecting ? (
          <CardCheck
            checked={selected}
            label={`Select backup from ${when}`}
            onToggle={() => onToggle(backup)}
          />
        ) : null}
        <span
          aria-hidden="true"
          className={cn(
            "mt-[7px] size-2 flex-none rounded-full",
            look.pulse && "animate-pulse"
          )}
          style={{ background: look.dot }}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-[1.35]">
          <span className="flex items-baseline gap-2">
            <span className="font-medium" suppressHydrationWarning>
              {when}
            </span>
            <span className="text-wz-fg-4 text-[12.5px] tabular-nums">
              {sizeOf(backup)}
            </span>
          </span>
          <span className="text-wz-fg-4 truncate text-[12.5px]">
            {showConnection ? `${backup.connectionName} · ` : ""}
            {backup.requestedByName ?? "someone"} · took {durationOf(backup)}
          </span>
          <span className={cn("text-[12.5px]", look.labelClass)}>
            {look.label}
          </span>
          <span className={cn("text-[12.5px] break-words", look.noteClass)}>
            {look.note}
          </span>
        </span>
      </div>
      {selecting ? null : (
        <RowActions
          backup={backup}
          canBackup={canBackup}
          onDeleted={onDeleted}
          when={when}
        />
      )}
    </ListCard>
  );
};
