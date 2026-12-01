"use client";

import {
  Button,
  buttonVariants,
  EmptyState,
  EnvTag,
  ErrorAlert,
  Input,
  PageHeader,
  PencilLine,
  Plus,
  ReadOnlyBanner,
  Search,
  SegmentedControl,
  SkeletonRows,
  StatusBadge,
  Store as StoreIcon,
  Trash2,
  toast,
} from "@repo/design-system";
import { Switch } from "@repo/design-system/components/ui/switch";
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
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { usePermissions } from "../lib/permissions";
import { queryKeys, useShopifyApps, useStores } from "../lib/queries";
import { type StoreAction, StoreActionDialog } from "./store-action-dialog";
import { StoreDrawer, useHealthCheck } from "./store-drawer";
import { needsAttention, reconnectHref, type Store } from "./store-labels";
import { StoresTabs } from "./stores-tabs";

type Filter = "all" | "attention" | "prod";

const COLUMNS = "minmax(240px,2.2fr) 130px 190px 90px 110px 110px";

interface TableActions {
  canManage: boolean;
  onAction: (action: StoreAction, store: Store) => void;
  onOpen: (storeId: string) => void;
  onReconnect: (store: Store) => void;
}

function StoreRow({
  store,
  canManage,
  onAction,
  onOpen,
  onReconnect,
}: TableActions & { store: Store }) {
  const enabled = store.status !== "DISCONNECTED";
  return (
    <TableRow data-testid={`store-${store.shopDomain}`}>
      <TableCell className="font-semibold">
        <button
          className="text-left hover:underline"
          onClick={() => onOpen(store.id)}
          type="button"
        >
          {store.name}
        </button>
      </TableCell>
      <TableCell className="text-muted-foreground">
        {store.shopDomain}
      </TableCell>
      <TableCell>
        <EnvTag compact environment={store.environment} />
      </TableCell>
      <TableCell>
        <StatusBadge className="h-6 px-2.5 text-sm" status={store.status} />
      </TableCell>
      <TableCell>
        <Switch
          aria-label={`Integration for ${store.name}`}
          checked={enabled}
          className="data-checked:bg-emerald-500 [&_[data-slot=switch-thumb]]:bg-white"
          disabled={!canManage}
          onCheckedChange={(checked) =>
            checked ? onReconnect(store) : onAction("disconnect", store)
          }
        />
      </TableCell>
      <TableCell>
        {canManage ? (
          <div className="flex justify-end gap-2">
            <Button
              aria-label={`Edit ${store.name}`}
              onClick={() => onOpen(store.id)}
              size="icon-sm"
              title="Edit store"
              variant="outline"
            >
              <PencilLine />
            </Button>
            <Button
              aria-label={`Delete ${store.name}`}
              className="text-destructive"
              onClick={() => onAction("delete", store)}
              size="icon-sm"
              title="Delete store"
              variant="outline"
            >
              <Trash2 />
            </Button>
          </div>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

const StoresHeader = ({
  appCount,
  canManage,
  organizationName,
  storeCount,
}: {
  appCount: number | undefined;
  storeCount: number | undefined;
  canManage: boolean;
  organizationName: string | undefined;
}) => (
  <>
    <PageHeader
      actions={
        canManage ? (
          <Link className={buttonVariants()} href="/stores/new">
            <Plus />
            Connect store
          </Link>
        ) : null
      }
      description={`Shopify stores connected to ${organizationName ?? "this organization"}. Open a store for health, scopes and webhook settings.`}
      title="Stores"
    />
    <StoresTabs appCount={appCount} current="stores" storeCount={storeCount} />
  </>
);

const StoresTable = ({
  rows,
  isLoading,
  ...actions
}: TableActions & {
  isLoading: boolean;
  rows: Store[];
}) => (
  <Table className="min-w-[760px] text-sm">
    <TableHeader className="[&_th]:font-semibold [&_th]:uppercase">
      <TableRow>
        <TableHead>Store</TableHead>
        <TableHead>Shopify domain</TableHead>
        <TableHead>Environment</TableHead>
        <TableHead>Status</TableHead>
        <TableHead>Integration</TableHead>
        <TableHead className="text-right">Actions</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {isLoading ? (
        <TableRow className="hover:bg-transparent">
          <TableCell className="h-auto p-0" colSpan={6}>
            <SkeletonRows columns={COLUMNS} label="Loading stores" />
          </TableCell>
        </TableRow>
      ) : (
        rows.map((store) => (
          <StoreRow key={store.id} store={store} {...actions} />
        ))
      )}
      {!isLoading && rows.length === 0 ? (
        <TableRow className="hover:bg-transparent">
          <TableCell
            className="h-auto py-8 text-center text-muted-foreground text-sm"
            colSpan={6}
          >
            No stores match this filter.
          </TableCell>
        </TableRow>
      ) : null}
    </TableBody>
  </Table>
);

const EmptyStores = ({ canManage }: { canManage: boolean }) => (
  <EmptyState
    action={
      canManage ? (
        <Link className={buttonVariants()} href="/stores/new">
          <Plus />
          Connect your first store
        </Link>
      ) : undefined
    }
    description="Connect a store to run GraphQL against it, build flows and receive webhooks. It takes about a minute with an access token."
    icon={<StoreIcon />}
    note={canManage ? undefined : "Only Owners can connect stores."}
    title="No stores connected yet"
  />
);

export function StoresPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { organization, refresh: refreshOrganizations } =
    useActiveOrganization();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const organizationId = organization?.id ?? null;
  const stores = useStores(organizationId);
  const apps = useShopifyApps(organizationId);
  const { check, checking } = useHealthCheck(organizationId);
  const [selection, setSelection] = useState<{
    action: StoreAction;
    storeId: string;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const canManage = can("stores:manage");

  const all = stores.data ?? [];
  const selectedStore = all.find((store) => store.id === selection?.storeId);
  const attention = all.filter(needsAttention);
  const production = all.filter(({ environment }) => environment === "PROD");
  const needle = query.trim().toLowerCase();
  const scoped = { all, attention, prod: production }[filter];
  const rows = scoped.filter(
    (store) =>
      !needle ||
      `${store.name} ${store.shopDomain}`.toLowerCase().includes(needle)
  );
  const isLoading = stores.isLoading || permissionsLoading;
  const isEmpty = !(isLoading || stores.isError) && all.length === 0;
  const showTable = !(isEmpty || stores.isError);
  const openId = searchParams.get("store");
  const open = all.find(({ id }) => id === openId) ?? null;

  const setOpen = (storeId: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (storeId) {
      params.set("store", storeId);
    } else {
      params.delete("store");
    }
    const search = params.toString();
    window.history.replaceState(
      null,
      "",
      search ? `${pathname}?${search}` : pathname
    );
  };
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.stores(organizationId),
    });

  const confirmationInDrawer =
    selection?.action === "delete" && open?.id === selection.storeId;
  const refreshAfterAction = async () => {
    setSelection(null);
    if (confirmationInDrawer) {
      setOpen(null);
    }
    await Promise.all([
      refresh(),
      ...(selection?.action === "delete"
        ? [refreshOrganizations(), apps.refetch()]
        : []),
      queryClient.invalidateQueries({
        queryKey: queryKeys.runs(organizationId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.flows(organizationId),
      }),
    ]);
  };
  const confirmation =
    selection && selectedStore && canManage ? (
      <StoreActionDialog
        action={selection.action}
        onClose={() => setSelection(null)}
        onSaved={refreshAfterAction}
        store={selectedStore}
      />
    ) : null;
  const tableConfirmation = confirmationInDrawer ? null : confirmation;

  return (
    <>
      <StoresHeader
        appCount={apps.data?.length}
        canManage={canManage}
        organizationName={organization?.name}
        storeCount={stores.data?.length}
      />

      {permissionsLoading || canManage ? null : (
        <ReadOnlyBanner>
          You can view stores but not change them. Ask an Owner for the{" "}
          <strong>Manage Shopify stores</strong> permission to connect,
          reconnect or disconnect.
        </ReadOnlyBanner>
      )}
      {stores.isError ? (
        <ErrorAlert
          message="Your connections are unaffected."
          onRetry={() => {
            toast.promise(stores.refetch({ throwOnError: true }), {
              error: "Could not load stores.",
              loading: "Loading stores…",
              success: "Stores loaded",
            });
          }}
          title="Couldn't load stores."
        />
      ) : null}

      {showTable ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-[0_1_300px]">
            <Search className="pointer-events-none absolute top-[9.5px] left-2.5 size-[15px] text-muted-foreground" />
            <Input
              aria-label="Filter stores"
              className="pl-8"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter by name or domain"
              type="search"
              value={query}
            />
          </div>
          <SegmentedControl
            aria-label="Show"
            onValueChange={setFilter}
            options={[
              { count: all.length, label: "All", value: "all" },
              {
                count: attention.length,
                label: "Needs attention",
                value: "attention",
              },
              { count: production.length, label: "Production", value: "prod" },
            ]}
            value={filter}
          />
        </div>
      ) : null}

      {isEmpty ? <EmptyStores canManage={canManage} /> : null}

      {showTable ? (
        <StoresTable
          canManage={canManage}
          isLoading={isLoading}
          onAction={(action, store) =>
            setSelection({ action, storeId: store.id })
          }
          onOpen={setOpen}
          onReconnect={(store) => router.push(reconnectHref(store))}
          rows={rows}
        />
      ) : null}

      {tableConfirmation}
      <StoreDrawer
        canManage={canManage}
        checking={checking === open?.id}
        confirmation={confirmationInDrawer ? confirmation : null}
        onCheck={() => open && check(open)}
        onClose={() => setOpen(null)}
        onDelete={(store) =>
          setSelection({ action: "delete", storeId: store.id })
        }
        onRefresh={refresh}
        store={open}
      />
    </>
  );
}
