"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Activity,
  Button,
  ContextChip,
  EmptyState,
  type Environment,
  EnvTag,
  ErrorAlert,
  HardDrive,
  HardDriveDownload,
  Input,
  LoaderCircle,
  notifyAction,
  PageHeader,
  PencilLine,
  RefreshCw,
  SegmentedControl,
  ShellHeader,
  ShieldCheck,
  Shimmer,
  SkeletonRows,
  StatusBadge,
  TriangleAlert,
  toast,
} from "@repo/design-system";
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/design-system/components/ui/alert-dialog";
import { Field, FieldLabel } from "@repo/design-system/components/ui/field";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { notifyLoad } from "../../lib/action-toast";
import {
  formatBytes,
  formatDateTime,
  formatDuration,
  plural,
} from "../../lib/format";
import { ENVIRONMENT_OPTIONS } from "../../stores/store-labels";
import { BackupsTable } from "../backups-table";
import { ConnectionUrlField } from "../connection-url-field";
import { DatabaseChip } from "../connections-panel";
import {
  type DatabaseBackup,
  type DatabaseConnection,
  ENGINE_LABELS,
  isBackupActive,
  sslLabel,
} from "../database-labels";

const REFRESH_INTERVAL_MS = 3000;
const FRESH_HIGHLIGHT_MS = 4000;
const ENVIRONMENT_WORDS = {
  DEV: "development",
  PROD: "production",
  STAGING: "staging",
} as const;

const connectionKey = (connectionId: string) => [
  "database-connection",
  connectionId,
];
const backupsKey = (connectionId: string) => [
  "database-connection-backups",
  connectionId,
];

const useConnectionBackups = (connectionId: string) =>
  useQuery({
    queryFn: () => apiClient.databaseBackups.list({ connectionId }),
    queryKey: backupsKey(connectionId),
    // Keeps refreshing only while a backup can still change.
    refetchInterval: (query) =>
      query.state.data?.data.some((backup) => isBackupActive(backup.status))
        ? REFRESH_INTERVAL_MS
        : false,
  });

/**
 * Says so when a backup that was running on this page finishes, and marks
 * its row for a moment. Long work keeps going if the page is left.
 */
const useBackupCompletion = (
  connection: DatabaseConnection | undefined,
  backups: DatabaseBackup[]
) => {
  const previous = useRef(new Map<string, string>());
  const [freshId, setFreshId] = useState<string | null>(null);
  useEffect(() => {
    for (const backup of backups) {
      const before = previous.current.get(backup.id);
      if (before && isBackupActive(before as DatabaseBackup["status"])) {
        if (backup.status === "COMPLETED") {
          toast.success("Backup completed", {
            description: `${connection?.name ?? "Database"} · ${formatBytes(backup.sizeBytes)} · ready to download`,
          });
          setFreshId(backup.id);
          window.setTimeout(() => setFreshId(null), FRESH_HIGHLIGHT_MS);
        }
        if (backup.status === "FAILED") {
          toast.error("Backup failed", {
            description: backup.error ?? undefined,
          });
        }
      }
    }
    previous.current = new Map(
      backups.map((backup) => [backup.id, backup.status])
    );
  }, [backups, connection?.name]);
  return freshId;
};

/** Rename the connection, change its environment, or replace its URL. */
function EditConnectionForm({
  connection,
  onDone,
}: {
  connection: DatabaseConnection;
  onDone: (updated: DatabaseConnection | null) => void;
}) {
  const [name, setName] = useState(connection.name);
  const [url, setUrl] = useState("");
  const [environment, setEnvironment] = useState<Environment>(
    connection.environment
  );
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      const { data } = await notifyAction(
        apiClient.databaseConnections.update({
          connectionId: connection.id,
          environment,
          name,
          ...(url.trim() ? { url } : {}),
        }),
        {
          error: "Could not save the connection",
          loading: "Saving connection…",
          success: "Connection updated",
        }
      );
      onDone(data);
    } catch (cause) {
      setError(getApiErrorMessage(cause, "Could not save the connection."));
      setIsSaving(false);
    }
  };

  return (
    <form
      className="rounded-card shadow-card grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] items-start gap-4 p-[18px]"
      onSubmit={submit}
    >
      {error ? (
        <ErrorAlert
          className="col-span-full"
          message={error}
          title="Not saved."
        />
      ) : null}
      <Field className="gap-1.5">
        <FieldLabel htmlFor="edit-connection-name">Name</FieldLabel>
        <Input
          id="edit-connection-name"
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
          required
          value={name}
        />
      </Field>
      <ConnectionUrlField
        hint="Leave blank to keep the current URL. A new URL is tested before it's saved."
        label="Database URL · leave blank to keep current"
        onChange={setUrl}
        placeholder="postgres://user:••••@host:5432/db"
        required={false}
        value={url}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Environment</span>
        <SegmentedControl
          aria-label="Environment"
          className="self-start"
          onValueChange={setEnvironment}
          options={ENVIRONMENT_OPTIONS}
          value={environment}
        />
      </div>
      <div className="col-span-full flex gap-2">
        <Button onClick={() => onDone(null)} type="button" variant="outline">
          Cancel
        </Button>
        <Button disabled={isSaving} type="submit">
          {isSaving ? <LoaderCircle className="animate-spin" /> : null}
          {isSaving ? "Testing…" : "Test & save"}
        </Button>
      </div>
    </form>
  );
}

const FactsStrip = ({
  connection,
  onChecked,
}: {
  connection: DatabaseConnection;
  onChecked: (connection: DatabaseConnection) => void;
}) => {
  const [isChecking, setIsChecking] = useState(false);
  const check = async () => {
    setIsChecking(true);
    try {
      const result = apiClient.databaseConnections
        .check({ connectionId: connection.id })
        .then(({ data }) => {
          onChecked(data);
          if (data.lastCheckError) {
            throw new Error(data.lastCheckError);
          }
          return data;
        });
      await notifyAction(result, {
        error: "Could not check the connection",
        loading: "Checking connection…",
        success: ({ databaseName }) =>
          `Connection OK · ${databaseName} is reachable`,
      });
    } catch {
      // The action toast reports the connection or transport error.
    } finally {
      setIsChecking(false);
    }
  };
  const facts = [
    ["Host", connection.host],
    ["Database", connection.databaseName],
    ["User", connection.username],
    [
      "Server version",
      `${ENGINE_LABELS[connection.engine]} ${connection.serverVersion ?? ""}`.trim(),
    ],
    ["Port · SSL", `${connection.port} · ${sslLabel(connection.sslMode)}`],
  ];
  return (
    <section className="rounded-card shadow-card overflow-hidden">
      <dl className="bg-border grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-px">
        {facts.map(([label, value]) => (
          <div className="bg-card min-w-0 px-4 py-3.5" key={label}>
            <dt className="text-muted-foreground mb-2 text-xs leading-none">
              {label}
            </dt>
            <dd
              className="truncate text-sm leading-[1.3] font-medium tabular-nums"
              title={value}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="border-border bg-sunken flex flex-wrap items-center gap-2.5 border-t px-4 py-2.5">
        <Activity className="text-muted-foreground size-3.5" />
        <span className="text-muted-foreground flex-1 text-sm leading-[1.4]">
          {isChecking
            ? "Checking connection…"
            : `Last checked ${formatDateTime(connection.lastCheckedAt)}`}
          {connection.lastCheckError && !isChecking ? (
            <span className="block text-(--status-danger-fg)">
              {connection.lastCheckError}
            </span>
          ) : null}
        </span>
        <Button
          disabled={isChecking}
          onClick={check}
          size="xs"
          variant="outline"
        >
          {isChecking ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <RefreshCw />
          )}
          Check connection
        </Button>
      </div>
    </section>
  );
};

const BackupConfirm = ({
  connection,
  lastCompleted,
  onConfirm,
  onOpenChange,
  open,
  starting,
}: {
  connection: DatabaseConnection;
  lastCompleted: DatabaseBackup | undefined;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  starting: boolean;
}) => {
  const prod = connection.environment === "PROD";
  const expectation =
    lastCompleted?.startedAt && lastCompleted.completedAt
      ? ` — the last backup took ${formatDuration(lastCompleted.startedAt, lastCompleted.completedAt)} for ${formatBytes(lastCompleted.sizeBytes)}`
      : "";
  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent>
        <AlertDialogHeader className="border-b-0 pb-0">
          <AlertDialogTitle>Back up {connection.name} now?</AlertDialogTitle>
          <AlertDialogDescription className="text-sm">
            Runs <span className="text-foreground-2 font-mono">pg_dump</span>{" "}
            against the {ENVIRONMENT_WORDS[connection.environment]} database.
            Read-only, but it adds load{expectation}.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogBody className="pt-3">
          <div className="rounded-menu border-border bg-sunken flex items-center gap-2.5 border px-3 py-2.5">
            <DatabaseChip size={28} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm leading-[1.3] font-semibold tabular-nums">
                {connection.databaseName}
              </span>
              <span className="text-muted-foreground block truncate text-xs leading-[1.3] tabular-nums">
                {connection.host}
              </span>
            </span>
            <EnvTag environment={connection.environment} />
          </div>
          <p className="text-muted-foreground flex items-center gap-2 text-sm leading-[1.4]">
            {prod ? (
              <TriangleAlert className="size-3.5" />
            ) : (
              <ShieldCheck className="size-3.5" />
            )}
            {prod
              ? "The file contains production data. Download only to trusted machines."
              : "The file contains all of this database's data."}
          </p>
        </AlertDialogBody>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button disabled={starting} onClick={onConfirm}>
            {starting ? "Starting…" : "Start backup"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

const DangerZone = ({
  connection,
  disabledReason,
}: {
  connection: DatabaseConnection;
  disabledReason: string | null;
}) => {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const remove = async () => {
    setIsWorking(true);
    try {
      await notifyAction(
        apiClient.databaseConnections.delete({ connectionId: connection.id }),
        {
          error: "Could not delete the connection",
          loading: "Deleting connection…",
          success: "Connection deleted",
        }
      );
      router.push("/database");
    } catch {
      setIsWorking(false);
    }
  };
  return (
    <section className="rounded-card flex flex-wrap items-center gap-4 p-4 shadow-[inset_0_0_0_1px_var(--prod-line)]">
      <div className="min-w-[240px] flex-1">
        <h2 className="text-foreground text-sm leading-[1.3] font-semibold tracking-[-0.01em]">
          Delete connection
        </h2>
        <p className="text-muted-foreground text-sm leading-normal">
          Removes the stored URL. Finished backups are kept and stay listed
          until you delete them.
        </p>
        {disabledReason ? (
          <p className="text-muted-foreground text-xs">{disabledReason}</p>
        ) : null}
      </div>
      <Button
        disabled={disabledReason !== null}
        onClick={() => setOpen(true)}
        size="sm"
        variant="destructive"
      >
        Delete connection…
      </Button>
      <AlertDialog onOpenChange={setOpen} open={open}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {connection.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its saved URL is removed. Finished backups are kept and stay
              listed until you delete them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button disabled={isWorking} onClick={remove} variant="danger">
              {isWorking ? "Deleting…" : "Delete connection"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};

const BackupsSection = ({
  backups,
  canBackup,
  freshId,
  onChanged,
}: {
  backups: ReturnType<typeof useConnectionBackups>;
  canBackup: boolean;
  freshId: string | null;
  onChanged: () => void;
}) => {
  const history = backups.data?.data ?? [];
  const completed = history.filter(({ status }) => status === "COMPLETED");
  const stored = completed.reduce(
    (sum, backup) => sum + Number(backup.sizeBytes ?? 0),
    0
  );
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[240px] flex-1">
          <h2 className="text-sm leading-[22px] font-semibold tracking-[-0.01em]">
            Backups
          </h2>
          <p className="text-muted-foreground text-sm leading-normal">
            Full copies in PostgreSQL custom format, restorable with{" "}
            <span className="font-mono text-sm">pg_restore</span>. Files are
            kept until you delete them.
          </p>
        </div>
        {completed.length > 0 ? (
          <span className="text-muted-foreground text-sm">
            {plural(completed.length, "file")} · {formatBytes(stored)} stored
          </span>
        ) : null}
      </div>
      {backups.isError ? (
        <ErrorAlert
          message={getApiErrorMessage(backups.error, "Could not load backups.")}
          onRetry={() =>
            notifyLoad(
              backups.refetch({ throwOnError: true }),
              "backups"
            ).catch(() => undefined)
          }
          title="Couldn't load backups."
        />
      ) : null}
      {backups.isPending ? (
        <div className="rounded-card shadow-card">
          <SkeletonRows
            columns="190px minmax(220px,1fr) 100px 100px 190px"
            count={3}
            label="Loading backups"
          />
        </div>
      ) : null}
      {backups.data && history.length === 0 ? (
        <EmptyState
          description={
            canBackup
              ? "Choose Back up now to take the first one."
              : "No backup has been taken yet."
          }
          icon={<HardDrive />}
          title="No backups"
        />
      ) : null}
      {history.length > 0 ? (
        <BackupsTable
          backups={history}
          canBackup={canBackup}
          freshId={freshId}
          onChanged={onChanged}
        />
      ) : null}
    </section>
  );
};

export function ConnectionDetail({
  canBackup,
  canManage,
  connectionId,
}: {
  canBackup: boolean;
  canManage: boolean;
  connectionId: string;
}) {
  const queryClient = useQueryClient();
  const connection = useQuery({
    queryFn: () => apiClient.databaseConnections.get({ connectionId }),
    queryKey: connectionKey(connectionId),
  });
  const backups = useConnectionBackups(connectionId);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [starting, setStarting] = useState(false);
  const current = connection.data?.data;
  const history = backups.data?.data ?? [];
  const active = history.find((backup) => isBackupActive(backup.status));
  const freshId = useBackupCompletion(current, history);

  if (connection.isError) {
    return (
      <ErrorAlert
        message={getApiErrorMessage(
          connection.error,
          "Could not load the connection."
        )}
        onRetry={() =>
          notifyLoad(
            connection.refetch({ throwOnError: true }),
            "connection"
          ).catch(() => undefined)
        }
        title="Couldn't load the connection."
      />
    );
  }
  if (!current) {
    return (
      <div className="flex flex-col gap-4" role="status">
        <span className="sr-only">Loading connection</span>
        <Shimmer className="h-8 w-64" />
        <Shimmer className="h-24 w-full" />
      </div>
    );
  }

  const setConnection = (updated: DatabaseConnection) =>
    queryClient.setQueryData(connectionKey(connectionId), { data: updated });

  const startBackup = async () => {
    setStarting(true);
    try {
      await notifyAction(apiClient.databaseBackups.start({ connectionId }), {
        error: "Could not start the backup",
        loading: "Starting backup…",
        success: "Backup started",
      });
      setConfirming(false);
      await backups.refetch();
    } catch {
      // On failure the toast reports the error and the dialog stays open.
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      <ShellHeader
        context={
          <ContextChip label="DB">
            <span className="tabular-nums">{current.name}</span>
            <EnvTag environment={current.environment} />
          </ContextChip>
        }
        crumbs={[
          { label: "Data" },
          { href: "/database", label: "Database" },
          { label: current.name },
        ]}
        linkComponent={Link}
      />
      <PageHeader
        actions={
          <>
            {canManage ? (
              <Button
                onClick={() => setEditing((value) => !value)}
                variant="outline"
              >
                <PencilLine />
                Edit
              </Button>
            ) : null}
            {canBackup ? (
              <Button
                disabled={Boolean(active)}
                onClick={() => setConfirming(true)}
              >
                {active ? (
                  <LoaderCircle className="animate-spin" />
                ) : (
                  <HardDriveDownload />
                )}
                {active
                  ? `Backing up… ${formatDuration(active.startedAt ?? active.createdAt)}`
                  : "Back up now"}
              </Button>
            ) : null}
          </>
        }
        description={
          <>
            {ENGINE_LABELS[current.engine]} {current.serverVersion ?? ""} ·{" "}
            <span className="text-sm tabular-nums">{current.databaseName}</span>
          </>
        }
        title={current.name}
        titleAdornment={
          <>
            <EnvTag environment={current.environment} />
            <StatusBadge
              status={current.lastCheckError ? "UNREACHABLE" : "REACHABLE"}
            />
          </>
        }
      />
      <FactsStrip connection={current} onChecked={setConnection} />
      {editing ? (
        <EditConnectionForm
          connection={current}
          onDone={(updated) => {
            if (updated) {
              setConnection(updated);
            }
            setEditing(false);
          }}
        />
      ) : null}
      <BackupsSection
        backups={backups}
        canBackup={canBackup}
        freshId={freshId}
        onChanged={() => backups.refetch()}
      />
      {canManage ? (
        <DangerZone
          connection={current}
          disabledReason={
            active ? "Wait for the running backup to finish first." : null
          }
        />
      ) : null}
      <BackupConfirm
        connection={current}
        lastCompleted={history.find(({ status }) => status === "COMPLETED")}
        onConfirm={startBackup}
        onOpenChange={setConfirming}
        open={confirming}
        starting={starting}
      />
    </>
  );
}
