"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  Check,
  EnvPill,
  HardDriveDownload,
  LoaderCircle,
  PencilLine,
  SkeletonRows,
  SquareCode,
  TriangleAlert,
  toast,
} from "@repo/design-system";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { formatDuration } from "../lib/format";
import { BackupsTable, useTick } from "./backups-table";
import {
  type DatabaseBackup,
  type DatabaseConnection,
  ENGINE_LABELS,
  isBackupActive,
  reachOf,
} from "./database-labels";

const REFRESH_INTERVAL_MS = 3000;
/** How long "Backed up" and a finished row's flash stay. */
const DONE_HOLD_MS = 1600;

export const backupsKey = (connectionId: string) => [
  "database-connection-backups",
  connectionId,
];

export const useConnectionBackups = (connectionId: string, enabled = true) =>
  useQuery({
    enabled: enabled && connectionId !== "",
    queryFn: () => apiClient.databaseBackups.list({ connectionId }),
    queryKey: backupsKey(connectionId),
    // Keeps refreshing only while a backup can still change.
    refetchInterval: (query) =>
      query.state.data?.data.some((backup) => isBackupActive(backup.status))
        ? REFRESH_INTERVAL_MS
        : false,
  });

/**
 * Notices a backup that was running on this page finish: a completed one
 * flashes its row and the button says "Backed up"; a failed one toasts.
 */
const useBackupCompletion = (backups: readonly DatabaseBackup[]) => {
  const previous = useRef(new Map<string, DatabaseBackup["status"]>());
  const [freshId, setFreshId] = useState<string | null>(null);
  useEffect(() => {
    for (const backup of backups) {
      const before = previous.current.get(backup.id);
      if (!(before && isBackupActive(before))) {
        continue;
      }
      if (backup.status === "COMPLETED") {
        setFreshId(backup.id);
        window.setTimeout(() => setFreshId(null), DONE_HOLD_MS);
      }
      if (backup.status === "FAILED") {
        toast.error("Backup failed", {
          description: backup.error ?? undefined,
        });
      }
    }
    previous.current = new Map(
      backups.map((backup) => [backup.id, backup.status])
    );
  }, [backups]);
  return freshId;
};

const BackupButton = ({
  active,
  done,
  onStart,
  starting,
}: {
  active: DatabaseBackup | undefined;
  done: boolean;
  onStart: () => void;
  starting: boolean;
}) => {
  // Keeps the elapsed time counting between refreshes.
  useTick(Boolean(active));
  let label = (
    <span className="wz-swap gap-2" key="idle">
      <HardDriveDownload aria-hidden="true" />
      Back up now
    </span>
  );
  if (starting) {
    label = (
      <span className="wz-swap gap-2" key="starting">
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        Starting backup…
      </span>
    );
  } else if (active) {
    label = (
      <span className="wz-swap gap-2" key="running">
        <LoaderCircle aria-hidden="true" className="animate-spin" />
        Backing up… {formatDuration(active.startedAt ?? active.createdAt)}
      </span>
    );
  } else if (done) {
    label = (
      <span className="wz-swap gap-2" key="done">
        <Check aria-hidden="true" />
        Backed up
      </span>
    );
  }
  return (
    // Stays at full strength while busy, so its progress label stays readable.
    <Button
      aria-busy={starting || Boolean(active)}
      className="h-9 min-w-[176px] tabular-nums max-sm:w-full"
      onClick={starting || active ? undefined : onStart}
    >
      {label}
    </Button>
  );
};

const Facts = ({ connection }: { connection: DatabaseConnection }) => {
  const reach = reachOf(connection);
  const cell = "flex min-w-0 flex-col gap-0.5 px-3.5 py-3";
  return (
    <dl className="border-wz-line-2 [&>div]:border-wz-line-2 m-0 grid grid-cols-2 overflow-hidden rounded-[10px] border md:grid-cols-4 [&>div+div]:md:border-l">
      <div className={cell}>
        <dt className="text-wz-fg-4 text-[12px]">Host</dt>
        <dd
          className="m-0 truncate font-mono text-[13px]"
          title={`${connection.host}:${connection.port}`}
        >
          {connection.host}
        </dd>
      </div>
      <div className={cell}>
        <dt className="text-wz-fg-4 text-[12px]">Database</dt>
        <dd className="m-0 truncate font-mono text-[13px]">
          {connection.databaseName}
        </dd>
      </div>
      <div className={cell}>
        <dt className="text-wz-fg-4 text-[12px]">Server</dt>
        <dd className="m-0 truncate text-[13px]">
          {connection.serverVersion
            ? `${ENGINE_LABELS[connection.engine]} ${connection.serverVersion}`
            : "—"}
        </dd>
      </div>
      <div className={cell}>
        <dt className="text-wz-fg-4 text-[12px]">Reachability</dt>
        <dd className="m-0 flex items-center gap-1.5 text-[13px]">
          <span
            aria-hidden="true"
            className="size-[7px] flex-none rounded-full"
            style={{ background: reach.dot }}
          />
          {reach.label}
        </dd>
      </div>
    </dl>
  );
};

const DownAlert = ({
  connection,
  onChecked,
}: {
  connection: DatabaseConnection;
  onChecked: (connection: DatabaseConnection) => void;
}) => {
  const [testing, setTesting] = useState(false);
  const testAgain = async () => {
    setTesting(true);
    try {
      const { data } = await apiClient.databaseConnections.check({
        connectionId: connection.id,
      });
      onChecked(data);
    } catch (cause) {
      toast.error("Couldn't test the connection", {
        description: getApiErrorMessage(cause, "Try again."),
      });
    } finally {
      setTesting(false);
    }
  };
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-[8px] border border-[color-mix(in_srgb,var(--wz-red)_35%,transparent)] bg-[color-mix(in_srgb,var(--wz-red)_8%,transparent)] py-2.5 pr-3 pl-3.5"
      role="alert"
    >
      <TriangleAlert
        aria-hidden="true"
        className="text-wz-red-2 size-4 flex-none"
      />
      <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-0.5 text-[13px]">
        <p className="m-0">
          <span className="font-medium">Can't reach this database.</span>{" "}
          <span className="text-wz-fg-3">
            Backups will fail until it's reachable.
          </span>
        </p>
        {connection.lastCheckError ? (
          <span className="text-wz-red-4 font-mono text-[12px] break-words">
            {connection.lastCheckError}
          </span>
        ) : null}
      </div>
      <Button
        aria-busy={testing}
        className="h-[30px] min-w-[112px] text-[13px]"
        disabled={testing}
        onClick={testAgain}
        variant="secondary"
      >
        {testing ? (
          <>
            <LoaderCircle aria-hidden="true" className="animate-spin" />
            Testing…
          </>
        ) : (
          "Test again"
        )}
      </Button>
    </div>
  );
};

/**
 * One connection: its name and environment, its facts, a warning when it
 * can't be reached, and its backups.
 */
export function ConnectionSection({
  canBackup,
  canManage,
  canQuery,
  connection,
  onChecked,
  onEdit,
  onSelectionChange,
  onStartSelecting,
  selected,
  selecting,
}: {
  canBackup: boolean;
  canManage: boolean;
  canQuery: boolean;
  connection: DatabaseConnection;
  onChecked: (connection: DatabaseConnection) => void;
  onEdit: () => void;
  onSelectionChange: (ids: ReadonlySet<string>) => void;
  onStartSelecting: () => void;
  selected: ReadonlySet<string>;
  selecting: boolean;
}) {
  const backups = useConnectionBackups(connection.id);
  const history = backups.data?.data ?? [];
  const active = history.find((backup) => isBackupActive(backup.status));
  const freshId = useBackupCompletion(history);
  const [starting, setStarting] = useState(false);

  const start = async () => {
    setStarting(true);
    try {
      await apiClient.databaseBackups.start({ connectionId: connection.id });
      await backups.refetch();
    } catch (cause) {
      toast.error("Couldn't start the backup", {
        action: { label: "Retry", onClick: () => start() },
        description: getApiErrorMessage(cause, "Try again."),
      });
    } finally {
      setStarting(false);
    }
  };

  const toggle = (backup: DatabaseBackup) => {
    const next = new Set(selected);
    if (next.has(backup.id)) {
      next.delete(backup.id);
    } else {
      next.add(backup.id);
    }
    onSelectionChange(next);
  };
  const toggleAll = () => {
    const all = history.every(({ id }) => selected.has(id));
    onSelectionChange(new Set(all ? [] : history.map(({ id }) => id)));
  };

  return (
    <section
      aria-labelledby="connection-title"
      className="flex min-w-0 flex-col gap-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2
          className="m-0 text-[18px] font-semibold tracking-[-0.015em]"
          id="connection-title"
        >
          {connection.name}
        </h2>
        <EnvPill environment={connection.environment} />
        <span className="flex-1" />
        {canManage ? (
          <Button
            aria-label="Edit connection"
            className="wz-tip size-9"
            onClick={onEdit}
            size="icon"
            variant="ghost"
          >
            <PencilLine aria-hidden="true" />
          </Button>
        ) : null}
        {canQuery ? (
          <Button
            className="h-9 max-sm:w-full"
            nativeButton={false}
            render={<Link href={`/database/${connection.id}/query`} />}
            variant="secondary"
          >
            <SquareCode aria-hidden="true" />
            SQL editor
          </Button>
        ) : null}
        {canBackup ? (
          <BackupButton
            active={active}
            done={freshId !== null}
            onStart={start}
            starting={starting}
          />
        ) : null}
      </div>
      <Facts connection={connection} />
      {reachOf(connection).state === "down" ? (
        <DownAlert connection={connection} onChecked={onChecked} />
      ) : null}
      {backups.isError ? (
        <div
          className="text-wz-fg-3 flex items-center gap-3 text-[13px]"
          role="alert"
        >
          Couldn't load backups.
          <Button
            className="h-[30px]"
            onClick={() => backups.refetch()}
            variant="secondary"
          >
            Retry
          </Button>
        </div>
      ) : null}
      {backups.isPending ? (
        <SkeletonRows
          columns="18px minmax(170px,1.3fr) minmax(170px,1.6fr) 90px 80px 120px"
          count={3}
          label="Loading backups"
        />
      ) : null}
      {backups.data ? (
        <BackupsTable
          backups={history}
          canBackup={canBackup}
          empty={
            <div className="border-wz-raised flex flex-col items-center gap-1.5 border-t px-4 py-10 text-center">
              <span className="font-medium">No backups</span>
              <span className="text-wz-fg-3 text-[13px]">
                {canBackup
                  ? "No backup has been taken yet. Use Back up now to take the first one."
                  : "No backup has been taken yet."}
              </span>
            </div>
          }
          freshId={freshId}
          onDeleted={(backup) => {
            const next = new Set(selected);
            next.delete(backup.id);
            onSelectionChange(next);
            backups.refetch();
          }}
          onStartSelecting={onStartSelecting}
          onToggle={toggle}
          onToggleAll={toggleAll}
          selected={selected}
          selecting={selecting}
          title="Backups"
        />
      ) : null}
    </section>
  );
}
