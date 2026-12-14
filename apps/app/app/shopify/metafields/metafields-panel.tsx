"use client";

import {
  Button,
  Copy,
  cn,
  DockButton,
  DockConfirm,
  DockSeparator,
  Lock,
  PageFrame,
  PageTitle,
  Plus,
  RefreshCw,
  SearchInput,
  SelectionDock,
  SelectModeButton,
  ShellHeader,
  StateCard,
  Store as StoreIcon,
  Tag,
  Trash2,
  toast,
  usePhone,
} from "@repo/design-system";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useActiveOrganization } from "../../lib/active-organization";
import { plural } from "../../lib/format";
import { usePermissions } from "../../lib/permissions";
import { type Store, useStores } from "../../lib/queries";
import { StorePicker } from "../../lib/store-picker";
import { CopyDrawer, definitionsKey } from "./copy-drawer";
import { CreateDrawer } from "./create-drawer";
import { DefinitionsTable, type DeleteMode } from "./definitions-table";
import { type DefinitionChanges, EditDrawer } from "./edit-drawer";
import {
  DELETE,
  type Definition,
  definitionKey,
  execute,
  listDefinitions,
  runMutation,
  TYPES,
  UPDATE,
} from "./metafields-api";
import { HeaderStorePicker, ResourcePicker } from "./metafields-header";
import { listMetaobjects } from "./metaobject-api";
import { metaobjectsKey } from "./metaobject-picker";
import { needsMetaobject } from "./metaobject-validation";
import {
  metafieldsHref,
  type Resource,
  resourceBySlug,
  resourceCountsKey,
  useResourceCounts,
} from "./resources";

/** How long a created or saved row stays lit. */
const FLASH_MS = 1600;
const errorText = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Shopify didn't accept it.";
const rememberKey = (organizationId: string) =>
  `wizdek:metafields-store:${organizationId}`;

const CRUMBS = [{ label: "Shopify" }, { label: "Metafields" }];

/** The page column: a scroll area with the board's 1180px measure. */
const Frame = ({
  children,
  overlay,
}: {
  children: ReactNode;
  overlay?: ReactNode;
}) => (
  <div className="relative flex min-h-0 flex-1 flex-col">
    <PageFrame dock>{children}</PageFrame>
    {overlay}
  </div>
);

export function MetafieldsPanel() {
  const { organization } = useActiveOrganization();
  const { can, isLoading } = usePermissions();
  const allowed = can("graphql:query") && can("stores:read");
  const stores = useStores(organization?.id ?? null, can("stores:read"));
  if (isLoading || !organization) {
    return (
      <Frame>
        <ShellHeader crumbs={CRUMBS} />
        <p className="text-wz-fg-4" role="status">
          Loading…
        </p>
      </Frame>
    );
  }
  if (!allowed) {
    return (
      <Frame>
        <ShellHeader crumbs={CRUMBS} />
        <StateCard
          actions={
            <Button
              nativeButton={false}
              render={<Link href="/settings/access" />}
              variant="secondary"
            >
              Open Access
            </Button>
          }
          icon={<Lock />}
          title="You can't manage metafields yet"
        >
          You need the stores:read and graphql:query permissions. Ask an Owner
          to give your role access in Organization › Access.
        </StateCard>
      </Frame>
    );
  }
  if (stores.isPending || stores.error) {
    return (
      <Frame>
        <ShellHeader crumbs={CRUMBS} />
        <p
          className={stores.error ? "text-wz-red-3" : "text-wz-fg-4"}
          role={stores.error ? "alert" : "status"}
        >
          {stores.error ? errorText(stores.error) : "Loading stores…"}
        </p>
      </Frame>
    );
  }
  return (
    <Workspace
      canMutate={can("graphql:mutate")}
      key={organization.id}
      organizationId={organization.id}
      stores={stores.data ?? []}
    />
  );
}

/** The chosen store and resource live in the URL, so links can open them. */
const useLocation = (organizationId: string, stores: readonly Store[]) => {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const resource = resourceBySlug(params.get("resource"));
  const storeParam = params.get("store");
  const store =
    stores.find(
      (item) => item.id === storeParam && item.status === "CONNECTED"
    ) ?? null;
  const go = (storeId: string | null, slug: string) =>
    router.replace(metafieldsHref(storeId, slug), { scroll: false });

  // Open the store used last time when the link names none.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || storeParam || path !== "/shopify/metafields") {
      return;
    }
    restored.current = true;
    const last = window.localStorage.getItem(rememberKey(organizationId));
    if (
      last &&
      stores.some((item) => item.id === last && item.status === "CONNECTED")
    ) {
      router.replace(metafieldsHref(last, resource.slug), { scroll: false });
    }
  }, [organizationId, path, resource.slug, router, storeParam, stores]);

  useEffect(() => {
    if (store) {
      window.localStorage.setItem(rememberKey(organizationId), store.id);
    }
  }, [organizationId, store]);

  return {
    pickResource: (next: Resource) => go(store?.id ?? null, next.slug),
    pickStore: (next: Store) => go(next.id, resource.slug),
    resource,
    store,
  };
};

function Workspace({
  canMutate,
  organizationId,
  stores,
}: {
  canMutate: boolean;
  organizationId: string;
  stores: readonly Store[];
}) {
  const { pickResource, pickStore, resource, store } = useLocation(
    organizationId,
    stores
  );
  const counts = useResourceCounts(store?.id ?? null);
  const firstConnected = stores.find((item) => item.status === "CONNECTED");
  const header = (
    <ShellHeader
      context={
        store ? (
          <HeaderStorePicker onPick={pickStore} store={store} stores={stores} />
        ) : null
      }
      crumbs={
        store
          ? [
              ...CRUMBS,
              {
                label: (
                  <ResourcePicker
                    counts={counts.data}
                    onPick={pickResource}
                    resource={resource}
                  />
                ),
              },
            ]
          : CRUMBS
      }
    />
  );
  if (!store) {
    return (
      <Frame>
        {header}
        <StateCard
          actions={
            <>
              {firstConnected ? (
                <Button onClick={() => pickStore(firstConnected)}>
                  Use {firstConnected.name}
                </Button>
              ) : null}
              <Button
                nativeButton={false}
                render={<Link href="/stores/new" />}
                variant={firstConnected ? "secondary" : "default"}
              >
                Connect a store
              </Button>
            </>
          }
          icon={<StoreIcon />}
          title="Choose a store"
        >
          {firstConnected
            ? "Choose a connected store to view its metafield definitions."
            : "Connect a store to view and manage its metafield definitions."}
        </StateCard>
      </Frame>
    );
  }
  return (
    <DefinitionsView
      canMutate={canMutate}
      header={header}
      key={`${store.id}:${resource.slug}`}
      pickers={
        // Phones pick the store and resource here; the header hides them.
        <div className="grid grid-cols-2 gap-2 sm:hidden">
          <StorePicker field onPick={pickStore} store={store} stores={stores} />
          <ResourcePicker
            counts={counts.data}
            field
            onPick={pickResource}
            resource={resource}
          />
        </div>
      }
      resource={resource}
      store={store}
      stores={stores}
    />
  );
}

const useFlash = () => {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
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
    flash: (next: string[]) => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
      setKeys(new Set(next));
      timer.current = setTimeout(() => setKeys(new Set()), FLASH_MS);
    },
    keys,
  };
};

const valuesNote = (
  mode: DeleteMode,
  count: number,
  resource: Resource,
  many: boolean
) => {
  const where = plural(count, resource.one, resource.label.toLowerCase());
  if (!count) {
    return many
      ? "No values were stored in them."
      : "No values were stored in it.";
  }
  if (mode === "values") {
    return many
      ? `Their values were removed from Shopify (${count.toLocaleString("en-US")} in total).`
      : `Its values were removed from ${where}.`;
  }
  return many
    ? `Their ${count.toLocaleString("en-US")} values stay in Shopify without a definition.`
    : `Its values on ${where} stay in Shopify without a definition.`;
};

const TitleBlock = ({
  canMutate,
  children,
  resource,
}: {
  canMutate: boolean;
  children: ReactNode;
  resource: Resource;
}) => (
  <PageTitle
    actions={children}
    description="Manage definitions for one store. Create several fields in one pass, without opening a separate form for each."
    title={
      <>
        <span className="sm:hidden">Metafields</span>
        <span className="max-sm:hidden">{resource.label} definitions</span>
      </>
    }
  >
    {canMutate ? null : (
      <p className="text-wz-fg-4 m-0 text-[12.5px]">
        Read-only: creating, editing and deleting needs the graphql:mutate
        permission.
      </p>
    )}
  </PageTitle>
);

const Toolbar = ({
  countLabel,
  fetching,
  onRefresh,
  onSearch,
  search,
  selectMode,
}: {
  countLabel: string;
  fetching: boolean;
  onRefresh: () => void;
  onSearch: (value: string) => void;
  search: string;
  /** On phones, the way into select mode. */
  selectMode: ReactNode;
}) => (
  <div className="flex items-center gap-2">
    <SearchInput
      aria-label="Search definitions"
      className="h-[34px] w-[320px] max-w-full max-sm:w-auto max-sm:flex-1"
      onChange={(event) => onSearch(event.target.value)}
      placeholder="Search name or namespace.key"
      value={search}
    />
    <Button
      aria-label="Refresh definitions"
      className="wz-tip size-[34px] p-0 max-xl:size-10"
      disabled={fetching}
      onClick={onRefresh}
      variant="ghost"
    >
      <RefreshCw
        aria-hidden="true"
        className={cn(fetching && "animate-spin")}
      />
    </Button>
    {selectMode}
    <span className="flex-1 max-sm:hidden" />
    <span
      className="text-wz-fg-4 text-[13px] tabular-nums max-sm:sr-only"
      role="status"
    >
      {countLabel}
    </span>
  </div>
);

/** The dock for checked rows, and the delete confirm above it. */
function SelectionActions({
  asking,
  busy,
  canMutate,
  chosen,
  onAsk,
  onClear,
  onCopy,
  onDelete,
}: {
  asking: boolean;
  busy: boolean;
  canMutate: boolean;
  chosen: readonly Definition[];
  onAsk: (asking: boolean) => void;
  onClear: () => void;
  onCopy: () => void;
  onDelete: (mode: DeleteMode) => void;
}) {
  const stored = chosen.reduce(
    (total, item) => total + item.metafieldsCount,
    0
  );
  return (
    <>
      <SelectionDock count={chosen.length} onClear={onClear}>
        <DockButton
          disabled={!canMutate || busy}
          label="Copy to store"
          onClick={onCopy}
          shortLabel="Copy"
        >
          <Copy />
        </DockButton>
        <DockSeparator />
        <DockButton
          danger
          disabled={!canMutate || busy}
          label="Delete selected"
          onClick={() => onAsk(true)}
          shortLabel="Delete"
        >
          <Trash2 />
        </DockButton>
      </SelectionDock>
      {asking ? (
        <DockConfirm
          busy={busy}
          confirmLabel={
            stored ? "Delete with values" : `Delete ${chosen.length}`
          }
          danger
          description={
            stored
              ? `${stored.toLocaleString("en-US")} values are stored in them. Keep the values in Shopify, or delete them too. This can't be undone.`
              : "No values are stored in them. This can't be undone."
          }
          extraAction={
            stored
              ? {
                  label: "Definitions only",
                  onClick: () => onDelete("definition"),
                }
              : undefined
          }
          onCancel={() => onAsk(false)}
          onConfirm={() => onDelete(stored ? "values" : "definition")}
          title={`Delete ${plural(chosen.length, "definition")}?`}
        />
      ) : null}
    </>
  );
}

function DefinitionsView({
  canMutate,
  header,
  pickers,
  resource,
  store,
  stores,
}: {
  canMutate: boolean;
  header: ReactNode;
  /** The store and resource pickers phones show under the title. */
  pickers: ReactNode;
  resource: Resource;
  store: Store;
  stores: readonly Store[];
}) {
  const client = useQueryClient();
  const key = definitionsKey(
    store.organizationId,
    store.id,
    resource.ownerType
  );
  const definitions = useQuery({
    queryFn: () => listDefinitions(store.id, resource.ownerType),
    queryKey: key,
  });
  const types = useQuery({
    queryFn: async () =>
      (
        await execute<{ metafieldDefinitionTypes: { name: string }[] }>(
          store.id,
          TYPES
        )
      ).metafieldDefinitionTypes,
    queryKey: ["metafield-types", store.organizationId, store.id],
    staleTime: 10 * 60_000,
  });
  const all = definitions.data ?? [];
  const usesMetaobjects = all.some((item) => needsMetaobject(item.type.name));
  const metaobjects = useQuery({
    enabled: usesMetaobjects,
    queryFn: () => listMetaobjects(store.id),
    queryKey: metaobjectsKey(store.id),
  });
  const metaobjectNames = useMemo(
    () => new Map((metaobjects.data ?? []).map((item) => [item.id, item.name])),
    [metaobjects.data]
  );
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Phones show checkboxes only in select mode, started by "Select".
  const [selecting, setSelecting] = useState(false);
  const phone = usePhone();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Definition | null>(null);
  const [copying, setCopying] = useState(false);
  const [asking, setAsking] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const { flash, keys: flashing } = useFlash();

  const query = search.trim().toLowerCase();
  const shown = all.filter(
    (item) =>
      !query ||
      item.name.toLowerCase().includes(query) ||
      definitionKey(item).toLowerCase().includes(query)
  );
  const chosen = all.filter((item) => selected.has(item.id));
  const existing = useMemo(() => new Set(all.map(definitionKey)), [all]);
  const lower = resource.label.toLowerCase();
  const empty = Boolean(!definitions.error && definitions.data && !all.length);

  const refresh = () =>
    Promise.all([
      definitions.refetch(),
      client.invalidateQueries({ queryKey: resourceCountsKey(store.id) }),
    ]);

  let countLabel = plural(all.length, "definition");
  if (definitions.isFetching) {
    countLabel = "Loading definitions…";
  } else if (query) {
    countLabel = `${shown.length} of ${all.length}`;
  }

  const removeOne = async (definition: Definition, mode: DeleteMode) => {
    try {
      await runMutation(store.id, DELETE, {
        deleteValues: mode === "values",
        id: definition.id,
      });
    } catch (cause) {
      toast.error(`Couldn't delete ${definitionKey(definition)}`, {
        description: errorText(cause),
      });
      return false;
    }
    toast.success(`${definitionKey(definition)} deleted`, {
      description: valuesNote(
        mode,
        definition.metafieldsCount,
        resource,
        false
      ),
    });
    setSelected((current) => {
      const next = new Set(current);
      next.delete(definition.id);
      return next;
    });
    await refresh();
    return true;
  };

  const removeSelected = async (mode: DeleteMode) => {
    setBulkBusy(true);
    const failures: string[] = [];
    let removed = 0;
    let values = 0;
    for (const definition of chosen) {
      try {
        await runMutation(store.id, DELETE, {
          deleteValues: mode === "values",
          id: definition.id,
        });
        removed += 1;
        values += definition.metafieldsCount;
      } catch (cause) {
        failures.push(`${definitionKey(definition)}: ${errorText(cause)}`);
      }
    }
    if (removed) {
      toast.success(`${plural(removed, "definition")} deleted`, {
        description: valuesNote(mode, values, resource, true),
      });
    }
    if (failures.length) {
      toast.error(`Couldn't delete ${plural(failures.length, "definition")}`, {
        description: failures.join("\n"),
      });
    }
    setBulkBusy(false);
    setAsking(false);
    await refresh();
    setSelected(new Set());
  };

  const save = async (definition: Definition, changes: DefinitionChanges) => {
    await runMutation(store.id, UPDATE, {
      definition: {
        description: changes.description,
        key: definition.key,
        name: changes.name,
        namespace: definition.namespace,
        ownerType: resource.ownerType,
      },
    });
    await definitions.refetch();
    setEditing(null);
    flash([definitionKey(definition)]);
  };

  const dock =
    chosen.length > 0 && !copying ? (
      <SelectionActions
        asking={asking}
        busy={bulkBusy}
        canMutate={canMutate}
        chosen={chosen}
        onAsk={setAsking}
        onClear={() => {
          setSelected(new Set());
          setSelecting(false);
          setAsking(false);
        }}
        onCopy={() => {
          setAsking(false);
          setCopying(true);
        }}
        onDelete={removeSelected}
      />
    ) : null;

  const createButton = (
    <Button
      aria-label="Create definitions"
      disabled={!(canMutate && types.data)}
      onClick={() => setCreating(true)}
      title={canMutate ? undefined : "Needs the graphql:mutate permission"}
    >
      <Plus aria-hidden="true" />
      Create<span className="max-sm:hidden"> definitions</span>
    </Button>
  );

  return (
    <Frame overlay={dock}>
      {header}
      <TitleBlock canMutate={canMutate} resource={resource}>
        {createButton}
      </TitleBlock>
      {pickers}
      <Toolbar
        countLabel={countLabel}
        fetching={definitions.isFetching}
        onRefresh={() => {
          refresh();
          types.refetch();
        }}
        onSearch={setSearch}
        search={search}
        selectMode={
          phone && shown.length > 0 ? (
            <SelectModeButton
              onSelectAll={() =>
                setSelected(new Set(shown.map(({ id }) => id)))
              }
              onStart={() => setSelecting(true)}
              selecting={selecting}
            />
          ) : null
        }
      />
      {types.error ? (
        <p className="text-wz-red-3 m-0 text-[13px]" role="alert">
          Couldn't load the field types: {errorText(types.error)}
        </p>
      ) : null}
      {definitions.error ? (
        <StateCard
          actions={
            <Button onClick={() => definitions.refetch()} variant="secondary">
              Try again
            </Button>
          }
          icon={<Tag />}
          title="Couldn't load definitions"
        >
          {errorText(definitions.error)}
        </StateCard>
      ) : null}
      {empty ? (
        <StateCard
          actions={canMutate ? createButton : undefined}
          icon={<Tag />}
          title={`No ${lower} definitions yet`}
        >
          Create the fields your team fills in for {lower}. You can add several
          at once.
        </StateCard>
      ) : null}
      {definitions.error || empty ? null : (
        <DefinitionsTable
          canMutate={canMutate}
          flash={flashing}
          loading={definitions.isPending}
          metaobjectNames={metaobjectNames}
          onDelete={removeOne}
          onEdit={setEditing}
          onSelect={setSelected}
          phone={phone}
          resource={resource}
          rows={shown}
          search={search}
          selected={selected}
          selecting={selecting}
        />
      )}
      <CreateDrawer
        existing={existing}
        onClose={() => setCreating(false)}
        onCreated={async (created) => {
          await refresh();
          flash(created);
        }}
        open={creating}
        ownerType={resource.ownerType}
        resourceLower={lower}
        storeId={store.id}
        storeName={store.name}
        types={types.data ?? []}
      />
      <EditDrawer
        canMutate={canMutate}
        definition={editing}
        onClose={() => setEditing(null)}
        onDelete={removeOne}
        onSave={save}
        resource={resource}
        storeName={store.name}
      />
      <CopyDrawer
        onClose={(copied) => {
          setCopying(false);
          if (copied) {
            setSelected(new Set());
            setSelecting(false);
          }
        }}
        open={copying}
        ownerType={resource.ownerType}
        resourceLabel={resource.label}
        selected={chosen}
        source={store}
        stores={stores}
      />
    </Frame>
  );
}
