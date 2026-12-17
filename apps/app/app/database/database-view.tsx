"use client";

import {
  Button,
  Database,
  EmptyState,
  Lock,
  PageFrame,
  PageTitle,
  Plus,
  ReadOnlyBanner,
  ShellHeader,
  SkeletonRows,
} from "@repo/design-system";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { usePermissions } from "../lib/permissions";
import {
  queryKeys,
  useDatabaseConnections,
  useOrganizationBackups,
} from "../lib/queries";
import { BackupsDock } from "./backups-dock";
import { BackupsTable } from "./backups-table";
import { ConnectionDrawer } from "./connection-drawer";
import { ConnectionSection, useConnectionBackups } from "./connection-section";
import { ConnectionSwitcher } from "./connection-switcher";
import type { DatabaseBackup, DatabaseConnection } from "./database-labels";

type DrawerMode = "add" | "edit";

const NO_SELECTION: ReadonlySet<string> = new Set();

/** Backups whose connection was deleted; kept until someone deletes them. */
const OrphanedBackups = ({
  backups,
  canBackup,
  onDeleted,
  onSelectionChange,
  onStartSelecting,
  selected,
  selecting,
}: {
  backups: readonly DatabaseBackup[];
  canBackup: boolean;
  onDeleted: () => void;
  onSelectionChange: (ids: ReadonlySet<string>) => void;
  onStartSelecting: () => void;
  selected: ReadonlySet<string>;
  selecting: boolean;
}) => (
  <section className="flex flex-col gap-3">
    <div className="flex flex-col gap-1">
      <h2 className="m-0 text-[15px] font-semibold tracking-[-0.01em]">
        Backups of deleted connections
      </h2>
      <p className="text-wz-fg-3 m-0 text-[13px]">
        Kept until you delete them.
      </p>
    </div>
    <BackupsTable
      backups={backups}
      canBackup={canBackup}
      freshId={null}
      onDeleted={onDeleted}
      onStartSelecting={onStartSelecting}
      onToggle={(backup) => {
        const next = new Set(selected);
        if (next.has(backup.id)) {
          next.delete(backup.id);
        } else {
          next.add(backup.id);
        }
        onSelectionChange(next);
      }}
      onToggleAll={() => {
        const all = backups.every(({ id }) => selected.has(id));
        onSelectionChange(new Set(all ? [] : backups.map(({ id }) => id)));
      }}
      selected={selected}
      selecting={selecting}
      showConnection
    />
  </section>
);

/** The selection dock over whichever backups are checked on the page. */
const SelectionDockFor = ({
  connectionId,
  onChanged,
  onClear,
  orphaned,
  selected,
  setSelected,
}: {
  connectionId: string | null;
  onChanged: () => void;
  onClear: () => void;
  orphaned: readonly DatabaseBackup[];
  selected: ReadonlySet<string>;
  setSelected: (ids: ReadonlySet<string>) => void;
}) => {
  const backups = useConnectionBackups(
    connectionId ?? "",
    connectionId !== null
  );
  const pool = [
    ...(connectionId ? (backups.data?.data ?? []) : []),
    ...orphaned,
  ];
  const chosen = pool.filter(({ id }) => selected.has(id));
  if (chosen.length === 0) {
    return null;
  }
  return (
    <BackupsDock
      backups={chosen}
      onClear={onClear}
      onDeleted={(ids) => {
        const next = new Set(selected);
        for (const id of ids) {
          next.delete(id);
        }
        setSelected(next);
        onChanged();
      }}
    />
  );
};

/** Phones switch connections under the title; the breadcrumb is hidden. */
const PhoneConnectionField = ({
  connections,
  current,
  onPick,
}: {
  connections: readonly DatabaseConnection[];
  current: DatabaseConnection | undefined;
  onPick: (connection: DatabaseConnection) => void;
}) =>
  current ? (
    <div className="sm:hidden">
      <ConnectionSwitcher
        connection={current}
        connections={connections}
        field
        onPick={onPick}
      />
    </div>
  ) : null;

/** "Database / [connection]", the connection picked from a list. */
const DatabaseCrumbs = ({
  connections,
  current,
  onPick,
}: {
  connections: readonly DatabaseConnection[];
  current: DatabaseConnection | undefined;
  onPick: (connection: DatabaseConnection) => void;
}) => (
  <ShellHeader
    crumbs={
      current
        ? [
            { label: "Database" },
            {
              label: (
                <ConnectionSwitcher
                  connection={current}
                  connections={connections}
                  onPick={onPick}
                />
              ),
            },
          ]
        : [{ label: "Database" }]
    }
    linkComponent={Link}
  />
);

/** Read-only, no-access, loading, failed and empty states. */
const DatabaseNotices = ({
  canManage,
  canRead,
  isEmpty,
  isError,
  isLoading,
  onAdd,
  onRetry,
  permissionsLoading,
}: {
  canManage: boolean;
  canRead: boolean;
  isEmpty: boolean;
  isError: boolean;
  isLoading: boolean;
  onAdd: () => void;
  onRetry: () => void;
  permissionsLoading: boolean;
}) => {
  if (permissionsLoading) {
    return null;
  }
  if (!canRead) {
    return (
      <EmptyState
        description="Seeing database connections needs the databases:read permission, because a connection reaches production data. Ask an Owner for access."
        icon={<Lock />}
        title="You don't have permission to see databases"
      />
    );
  }
  return (
    <>
      {canManage ? null : (
        <ReadOnlyBanner>
          You can see connections and their backups but not change them. Ask an
          Owner for the <strong>Manage databases</strong> permission to add or
          edit connections.
        </ReadOnlyBanner>
      )}
      {isError ? (
        <div
          className="text-wz-fg-3 flex items-center gap-3 text-[13px]"
          role="alert"
        >
          Couldn't load connections.
          <Button className="h-[30px]" onClick={onRetry} variant="secondary">
            Retry
          </Button>
        </div>
      ) : null}
      {isLoading ? (
        <SkeletonRows
          columns="minmax(170px,1.3fr) minmax(170px,1.6fr) 90px 80px"
          count={4}
          label="Loading connections"
        />
      ) : null}
      {isEmpty ? (
        <EmptyState
          action={
            canManage ? (
              <Button onClick={onAdd}>Add connection</Button>
            ) : undefined
          }
          description="Add a PostgreSQL connection to explore data, run SQL and take backups."
          icon={<Database />}
          note={
            canManage
              ? undefined
              : "Only people who can manage databases can add one."
          }
          title="No database connections"
        />
      ) : null}
    </>
  );
};

/**
 * The Database page: one connection at a time, picked from the breadcrumb,
 * with its facts and backups. `/database` opens the first connection.
 */
export function DatabaseView({
  connectionId,
  startAdding = false,
}: {
  connectionId: string | null;
  startAdding?: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { organization } = useActiveOrganization();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const organizationId = organization?.id ?? null;
  const canRead = can("databases:read");
  const canManage = can("databases:manage");
  const canBackup = can("databases:backup");
  const connections = useDatabaseConnections(organizationId, canRead);
  const orgBackups = useOrganizationBackups(organizationId, canRead);
  const [drawerOpen, setDrawerOpen] = useState(startAdding);
  // Kept while the drawer closes, so its content doesn't change mid-slide.
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("add");
  const openDrawer = (mode: DrawerMode) => {
    setDrawerMode(mode);
    setDrawerOpen(true);
  };

  const list = connections.data ?? [];
  const current: DatabaseConnection | undefined = connectionId
    ? list.find(({ id }) => id === connectionId)
    : list[0];
  const orphaned = (orgBackups.data ?? []).filter(
    (backup) => backup.connectionId === null
  );

  // `/database` opens the first connection; a deleted one goes back.
  const firstId = list[0]?.id;
  const missing = connectionId !== null && connections.isSuccess && !current;
  useEffect(() => {
    if (!(connectionId || startAdding) && firstId) {
      router.replace(`/database/${firstId}`);
    }
    if (missing) {
      router.replace("/database");
    }
  }, [connectionId, firstId, missing, router, startAdding]);

  // Checked rows belong to the connection on screen.
  const currentId = current?.id ?? null;
  // On phones, checkboxes show only in select mode; clearing leaves it.
  const [selection, setSelection] = useState<{
    ids: ReadonlySet<string>;
    owner: string | null;
    selecting: boolean;
  }>({ ids: NO_SELECTION, owner: null, selecting: false });
  const ours = selection.owner === currentId;
  const selected = ours ? selection.ids : NO_SELECTION;
  const selecting = ours && selection.selecting;
  const setSelected = (ids: ReadonlySet<string>) =>
    setSelection({ ids, owner: currentId, selecting });
  const startSelecting = () =>
    setSelection({ ids: selected, owner: currentId, selecting: true });
  const clearSelection = () =>
    setSelection({ ids: NO_SELECTION, owner: currentId, selecting: false });

  const refreshConnections = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.connections(organizationId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.backups(organizationId),
      }),
    ]);
  const setChecked = (updated: DatabaseConnection) => {
    queryClient.setQueryData<DatabaseConnection[]>(
      queryKeys.connections(organizationId),
      (old) =>
        old?.map((item) => (item.id === updated.id ? updated : item)) ?? old
    );
  };

  const isLoading = permissionsLoading || connections.isPending;
  const isEmpty = canRead && connections.isSuccess && list.length === 0;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <DatabaseCrumbs
        connections={list}
        current={current}
        onPick={(item) => router.push(`/database/${item.id}`)}
      />
      <PageFrame className="gap-6" dock={selected.size > 0}>
        <PageTitle
          actions={
            canManage ? (
              <Button
                className="h-9"
                onClick={() => openDrawer("add")}
                variant="secondary"
              >
                <Plus aria-hidden="true" />
                Add connection
              </Button>
            ) : null
          }
          description="Browse tables, run SQL and manage backups for your PostgreSQL connections."
          title="Database"
        />
        <PhoneConnectionField
          connections={list}
          current={current}
          onPick={(item) => router.push(`/database/${item.id}`)}
        />
        <DatabaseNotices
          canManage={canManage}
          canRead={canRead}
          isEmpty={isEmpty}
          isError={connections.isError}
          isLoading={isLoading}
          onAdd={() => openDrawer("add")}
          onRetry={() => connections.refetch()}
          permissionsLoading={permissionsLoading}
        />
        {current ? (
          <ConnectionSection
            canBackup={canBackup}
            canManage={canManage}
            canQuery={can("databases:query")}
            connection={current}
            key={current.id}
            onChecked={setChecked}
            onEdit={() => openDrawer("edit")}
            onSelectionChange={setSelected}
            onStartSelecting={startSelecting}
            selected={selected}
            selecting={selecting}
          />
        ) : null}
        {canRead && orphaned.length > 0 ? (
          <OrphanedBackups
            backups={orphaned}
            canBackup={canBackup}
            onDeleted={() => orgBackups.refetch()}
            onSelectionChange={setSelected}
            onStartSelecting={startSelecting}
            selected={selected}
            selecting={selecting}
          />
        ) : null}
      </PageFrame>

      {canBackup ? (
        <SelectionDockFor
          connectionId={currentId}
          onChanged={() => orgBackups.refetch()}
          onClear={clearSelection}
          orphaned={orphaned}
          selected={selected}
          setSelected={setSelected}
        />
      ) : null}

      {organizationId && canManage ? (
        <ConnectionDrawer
          connection={drawerMode === "edit" ? (current ?? null) : null}
          existingNames={list.map(({ name }) => name)}
          onClosed={() => {
            // Leave /database/new once the drawer has closed, so the sidebar's
            // add button (and a reload) opens it again instead of doing nothing.
            // After a save the page has already moved to the new connection.
            if (startAdding && window.location.pathname === "/database/new") {
              router.replace(
                currentId ? `/database/${currentId}` : "/database"
              );
            }
          }}
          onDeleted={async () => {
            setDrawerOpen(false);
            await refreshConnections();
            router.replace("/database");
          }}
          onOpenChange={setDrawerOpen}
          onSaved={async (saved) => {
            setDrawerOpen(false);
            await refreshConnections();
            if (saved.id !== current?.id) {
              router.push(`/database/${saved.id}`);
            }
          }}
          open={drawerOpen}
          organizationId={organizationId}
        />
      ) : null}
    </div>
  );
}
