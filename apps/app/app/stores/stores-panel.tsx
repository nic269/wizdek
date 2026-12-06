"use client";

import {
  Button,
  EmptyState,
  ErrorAlert,
  Plus,
  ReadOnlyBanner,
  Search,
  SegmentedControl,
  SkeletonRows,
  Store as StoreIcon,
  TriangleAlert,
  toast,
} from "@repo/design-system";
import { Input } from "@repo/design-system/components/ui/input";
import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { usePermissions } from "../lib/permissions";
import { queryKeys, useShopifyApps, useStores } from "../lib/queries";
import { ConnectStoreDrawer } from "./connect-store-drawer";
import { StoreDrawer } from "./store-drawer";
import {
  type ConnectMethod,
  type ConnectPreset,
  ENVIRONMENTS,
  needsAttention,
  presetFor,
  type Store,
} from "./store-labels";
import { reconnectAll, StoresSelectionDock } from "./stores-selection-dock";
import { StoresTable } from "./stores-table";
import { StoresTabs } from "./stores-tabs";

type Filter = "all" | "attention" | "DEV" | "PROD" | "STAGING";

const METHODS: readonly string[] = ["creds", "oauth", "token"];

/** Reads `?connect=token&shop=…`, which `/stores/new` and old links send. */
const presetFromParams = (params: URLSearchParams): ConnectPreset | null => {
  const method = params.get("connect");
  if (method === null) {
    return null;
  }
  const environment = params.get("environment");
  return {
    appId: params.get("app") ?? undefined,
    environment: ENVIRONMENTS.find((value) => value === environment),
    method: METHODS.includes(method) ? (method as ConnectMethod) : undefined,
    shop: params.get("shop") ?? undefined,
  };
};

/** Replaces the query string without a navigation. */
const useQueryState = () => {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [params, setParams] = useState(
    () => new URLSearchParams(searchParams.toString())
  );
  const update = (change: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params.toString());
    change(next);
    setParams(next);
    const search = next.toString();
    window.history.replaceState(
      null,
      "",
      search ? `${pathname}?${search}` : pathname
    );
  };
  return { params, update };
};

const TitleBlock = ({ action }: { action: ReactNode }) => (
  <div className="flex flex-wrap items-end justify-between gap-4">
    <div className="flex flex-col gap-1.5">
      <h1 className="m-0 text-[22px] font-semibold tracking-[-0.025em]">
        Stores
      </h1>
      <p className="text-wz-fg-3 m-0 text-[14px]">
        Shopify stores this organization can reach. Open one to change its
        credentials, API version or access.
      </p>
    </div>
    {action}
  </div>
);

const ReconnectBanner = ({
  canManage,
  stores,
}: {
  canManage: boolean;
  stores: readonly Store[];
}) => {
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  if (stores.length === 0) {
    return null;
  }
  const one = stores.length === 1;
  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-[10px] border px-3.5 py-3"
      role="status"
      style={{
        background: "color-mix(in srgb, var(--wz-amber) 6%, transparent)",
        borderColor: "color-mix(in srgb, var(--wz-amber) 25%, transparent)",
      }}
    >
      <TriangleAlert
        aria-hidden="true"
        className="text-wz-amber size-4 flex-none"
      />
      <span className="min-w-0 flex-1 text-[13px]">
        <span className="text-wz-amber-2 font-medium">
          {stores.length} {one ? "store needs" : "stores need"} a reconnect.
        </span>{" "}
        <span className="text-wz-fg-3">
          Shopify revoked {one ? "its access token" : "their access tokens"}.
          Flows and GraphQL calls to {one ? "it" : "them"} fail until{" "}
          {one ? "it's" : "they're"} reconnected.
        </span>
      </span>
      {canManage ? (
        <Button
          aria-busy={busy}
          className="h-[30px]"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await reconnectAll(stores);
              await queryClient.invalidateQueries({ queryKey: ["stores"] });
            } finally {
              setBusy(false);
            }
          }}
          variant="secondary"
        >
          {busy ? "Reconnecting…" : "Reconnect all"}
        </Button>
      ) : null}
    </div>
  );
};

const EmptyStores = ({
  canManage,
  onConnect,
}: {
  canManage: boolean;
  onConnect: () => void;
}) => (
  <EmptyState
    action={
      canManage ? (
        <Button onClick={onConnect}>
          <Plus />
          Connect your first store
        </Button>
      ) : undefined
    }
    description="Connect a store to run GraphQL against it, build flows and receive webhooks. It takes about a minute with an access token."
    icon={<StoreIcon />}
    note={canManage ? undefined : "Only Owners can connect stores."}
    title="No stores connected yet"
  />
);

const filterStores = (stores: readonly Store[], filter: Filter) => {
  if (filter === "all") {
    return stores;
  }
  if (filter === "attention") {
    return stores.filter(needsAttention);
  }
  return stores.filter(({ environment }) => environment === filter);
};

const useFilters = (all: readonly Store[]) => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const needle = query.trim().toLowerCase();
  const rows = filterStores(all, filter).filter(
    (store) =>
      !needle ||
      `${store.name} ${store.shopDomain}`.toLowerCase().includes(needle)
  );
  const count = (value: Filter) => filterStores(all, value).length;
  const options: { count: number; label: string; value: Filter }[] = [
    { count: all.length, label: "All", value: "all" },
    { count: count("attention"), label: "Needs attention", value: "attention" },
    { count: count("PROD"), label: "Production", value: "PROD" },
    { count: count("STAGING"), label: "Staging", value: "STAGING" },
  ];
  if (count("DEV") > 0) {
    options.push({ count: count("DEV"), label: "Development", value: "DEV" });
  }
  let emptyMessage: string | null = null;
  if (rows.length === 0 && all.length > 0) {
    emptyMessage = needle
      ? `No stores match “${query.trim()}”.`
      : "No stores in this view.";
  }
  return {
    clear: () => {
      setQuery("");
      setFilter("all");
    },
    emptyMessage,
    filter,
    options,
    query,
    rows,
    setFilter,
    setQuery,
  };
};

const useSelection = (all: readonly Store[]) => {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  // Drop ids of stores that left the list, such as deleted ones.
  const present = new Set(
    all.filter(({ id }) => ids.has(id)).map(({ id }) => id)
  );
  const toggle = (store: Store) =>
    setIds((current) => {
      const next = new Set(current);
      if (next.has(store.id)) {
        next.delete(store.id);
      } else {
        next.add(store.id);
      }
      return next;
    });
  const toggleAll = (rows: readonly Store[]) =>
    setIds((current) => {
      const every = rows.every(({ id }) => current.has(id));
      const next = new Set(current);
      for (const { id } of rows) {
        if (every) {
          next.delete(id);
        } else {
          next.add(id);
        }
      }
      return next;
    });
  return {
    clear: () => setIds(new Set()),
    ids: present,
    stores: all.filter(({ id }) => present.has(id)),
    toggle,
    toggleAll,
  };
};

const StoresToolbar = ({
  filters,
}: {
  filters: ReturnType<typeof useFilters>;
}) => (
  <div className="flex flex-wrap items-center gap-2.5">
    <div className="relative min-w-[200px] flex-[0_1_280px]">
      <Search
        aria-hidden="true"
        className="text-wz-fg-4 pointer-events-none absolute top-[10.5px] left-2.5 size-[15px]"
      />
      <Input
        aria-label="Search stores"
        className="h-9 pl-8"
        onChange={(event) => filters.setQuery(event.target.value)}
        placeholder="Search name or domain"
        type="search"
        value={filters.query}
      />
    </div>
    <SegmentedControl
      aria-label="Show"
      onValueChange={filters.setFilter}
      options={filters.options}
      size="lg"
      value={filters.filter}
    />
  </div>
);

/** The open store and the connect drawer live in the query string. */
const useStoresUrl = () => {
  const { params, update } = useQueryState();
  const setOpen = (store: Store | null) =>
    update((next) => {
      if (store) {
        next.set("store", store.id);
      } else {
        next.delete("store");
      }
    });
  const openConnect = (preset: ConnectPreset) =>
    update((next) => {
      next.delete("store");
      next.set("connect", preset.method ?? "token");
      for (const [key, value] of [
        ["shop", preset.shop],
        ["environment", preset.environment],
        ["app", preset.appId],
      ] as const) {
        if (value) {
          next.set(key, value);
        } else {
          next.delete(key);
        }
      }
    });
  const closeConnect = () =>
    update((next) => {
      for (const key of ["connect", "shop", "environment", "app"]) {
        next.delete(key);
      }
    });
  return {
    closeConnect,
    connectPreset: presetFromParams(params),
    openConnect,
    openId: params.get("store"),
    setOpen,
  };
};

const StoresNotices = ({
  failed,
  onRetry,
  readOnly,
}: {
  failed: boolean;
  onRetry: () => void;
  readOnly: boolean;
}) => (
  <>
    {readOnly ? (
      <ReadOnlyBanner>
        You can view stores but not change them. Ask an Owner for the{" "}
        <strong>Manage Shopify stores</strong> permission to connect, reconnect
        or disconnect.
      </ReadOnlyBanner>
    ) : null}
    {failed ? (
      <ErrorAlert
        message="Your connections are unaffected."
        onRetry={onRetry}
        title="Couldn't load stores."
      />
    ) : null}
  </>
);

export function StoresPanel() {
  const queryClient = useQueryClient();
  const { organization, refresh: refreshOrganizations } =
    useActiveOrganization();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const organizationId = organization?.id ?? null;
  const stores = useStores(organizationId);
  const apps = useShopifyApps(organizationId);
  const canManage = can("stores:manage");
  const all = stores.data ?? [];
  const filters = useFilters(all);
  const selection = useSelection(all);
  const { closeConnect, connectPreset, openConnect, openId, setOpen } =
    useStoresUrl();
  const [freshIds, setFreshIds] = useState<ReadonlySet<string>>(new Set());

  const open = all.find(({ id }) => id === openId) ?? null;
  const isLoading = stores.isLoading || permissionsLoading;
  const isEmpty = !(isLoading || stores.isError) && all.length === 0;
  const showTable = !(isEmpty || stores.isError);
  const toReconnect = all.filter(
    ({ status }) => status === "RECONNECT_REQUIRED"
  );

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.stores(organizationId),
    });
  const refreshAfterDelete = async () => {
    await Promise.all([
      refresh(),
      refreshOrganizations(),
      apps.refetch(),
      queryClient.invalidateQueries({
        queryKey: queryKeys.runs(organizationId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.flows(organizationId),
      }),
    ]);
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto flex max-w-[1320px] flex-col gap-5 px-8 pt-7 pb-24">
          <TitleBlock
            action={
              canManage ? (
                <Button className="h-9" onClick={() => openConnect({})}>
                  <Plus aria-hidden="true" />
                  Connect store
                </Button>
              ) : null
            }
          />
          <StoresTabs
            appCount={apps.data?.length}
            current="stores"
            storeCount={stores.data?.length}
          />

          <StoresNotices
            failed={stores.isError}
            onRetry={() => {
              stores.refetch({ throwOnError: true }).catch(() => {
                toast.error("Couldn't load stores.");
              });
            }}
            readOnly={!(permissionsLoading || canManage)}
          />
          <ReconnectBanner canManage={canManage} stores={toReconnect} />

          {showTable ? <StoresToolbar filters={filters} /> : null}

          {isEmpty ? (
            <EmptyStores
              canManage={canManage}
              onConnect={() => openConnect({})}
            />
          ) : null}
          {showTable && isLoading ? (
            <SkeletonRows
              columns="18px minmax(220px,2.4fr) 120px 180px 100px minmax(140px,1fr) 196px"
              label="Loading stores"
            />
          ) : null}
          {showTable && !isLoading ? (
            <StoresTable
              canManage={canManage}
              emptyMessage={filters.emptyMessage}
              freshIds={freshIds}
              onClearFilters={filters.clear}
              onConnectAgain={(store) => openConnect(presetFor(store))}
              onOpen={setOpen}
              onReconnected={refresh}
              onToggle={selection.toggle}
              onToggleAll={() => selection.toggleAll(filters.rows)}
              rows={filters.rows}
              selected={selection.ids}
            />
          ) : null}
        </div>
      </div>

      {canManage && selection.stores.length > 0 ? (
        <StoresSelectionDock
          onChanged={refresh}
          onClear={selection.clear}
          stores={selection.stores}
        />
      ) : null}

      <StoreDrawer
        apps={apps.data ?? []}
        canManage={canManage}
        onClose={() => setOpen(null)}
        onDeleted={refreshAfterDelete}
        onReconnect={(store) => openConnect(presetFor(store))}
        onRefresh={refresh}
        store={open}
      />
      <ConnectStoreDrawer
        onClose={closeConnect}
        onConnected={async (storeIds) => {
          setFreshIds(new Set(storeIds));
          await refresh();
        }}
        open={canManage && connectPreset !== null}
        preset={connectPreset ?? {}}
      />
    </div>
  );
}
