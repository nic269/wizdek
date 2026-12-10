"use client";

import { getApiErrorMessage } from "@repo/api/client";
import {
  ActionButton,
  Button,
  CardCheck,
  CardChevron,
  CardList,
  cn,
  EnvPill,
  ListCard,
  PencilLine,
  RefreshCw,
  SkeletonRows,
  useAction,
  usePhone,
} from "@repo/design-system";
import { Checkbox } from "@repo/design-system/components/ui/checkbox";
import type { ReactNode } from "react";
import { reconnectStore, reconnectsInPlace } from "./store-actions";
import { activityOf, STATUS_LOOK, type Store } from "./store-labels";

// Below 1280px the API version and activity move under the store's name.
const GRID =
  "grid grid-cols-[18px_minmax(220px,2.4fr)_120px_180px_100px_minmax(140px,1fr)_196px] items-center gap-4 px-4 max-xl:grid-cols-[18px_minmax(0,1fr)_96px_150px_auto] max-xl:gap-3";

/** How long "Reconnected" stays on a row before the list refreshes. */
const RECONNECTED_HOLD_MS = 1400;

export interface RowActions {
  canManage: boolean;
  /** Opens the connect drawer for stores that need a new token or app. */
  onConnectAgain: (store: Store) => void;
  onOpen: (store: Store) => void;
  onReconnected: () => Promise<void>;
  onToggle: (store: Store) => void;
}

const canReconnect = (store: Store) =>
  store.status === "RECONNECT_REQUIRED" || store.status === "DISCONNECTED";

const StatusCell = ({
  reconnecting,
  store,
}: {
  reconnecting: boolean;
  store: Store;
}) => {
  if (reconnecting) {
    return (
      <span className="flex items-center gap-2 text-[13px]">
        <span
          aria-hidden="true"
          className="bg-wz-accent size-2 flex-none animate-pulse rounded-full"
        />
        <span className="wz-shine text-wz-accent-3">Reconnecting…</span>
      </span>
    );
  }
  const look = STATUS_LOOK[store.status];
  return (
    <span
      className="flex items-center gap-2 text-[13px]"
      style={{ color: look.fg }}
    >
      <span
        aria-hidden="true"
        className="size-2 flex-none rounded-full"
        style={{ background: look.dot }}
      />
      <span className="truncate">{look.label}</span>
    </span>
  );
};

/** A store's reconnect action and its button, for a row or a card. */
const useReconnect = (
  store: Store,
  { canManage, onConnectAgain, onReconnected }: RowActions,
  className: string
) => {
  const reconnect = useAction({
    failure: (cause) => ({
      description: getApiErrorMessage(cause, "Try again."),
      title: `Couldn't reconnect ${store.name}`,
    }),
    holdMs: RECONNECTED_HOLD_MS,
    onDone: (inPlace: boolean) => {
      if (inPlace) {
        onReconnected();
      }
    },
    run: () => reconnectStore(store),
  });
  const reconnecting = reconnect.phase === "pending";
  let button: ReactNode = null;
  if (canManage && canReconnect(store)) {
    button = reconnectsInPlace(store) ? (
      <ActionButton
        action={reconnect}
        className={className}
        doneLabel="Reconnected"
        pendingLabel="Working…"
        variant="secondary"
      >
        <RefreshCw aria-hidden="true" />
        Reconnect
      </ActionButton>
    ) : (
      <Button
        className={className}
        onClick={() => onConnectAgain(store)}
        variant="secondary"
      >
        <RefreshCw aria-hidden="true" />
        Reconnect
      </Button>
    );
  }
  return { button, reconnecting };
};

const FreshTag = () => (
  <span className="text-wz-accent-3 flex-none rounded-[5px] bg-[color-mix(in_srgb,var(--wz-accent)_14%,transparent)] px-1.5 py-px text-[11px] font-medium">
    New
  </span>
);

function StoreRow({
  fresh,
  selected,
  store,
  ...actions
}: RowActions & { fresh: boolean; selected: boolean; store: Store }) {
  const { onOpen, onToggle } = actions;
  const { button: reconnectButton, reconnecting } = useReconnect(
    store,
    actions,
    "h-[30px] min-w-[120px] max-xl:h-8"
  );
  return (
    <tr
      className={cn(
        GRID,
        "border-wz-raised min-h-[58px] border-t py-2.5 transition-colors max-xl:min-h-[68px]",
        selected && "bg-[color-mix(in_srgb,var(--wz-accent)_6%,transparent)]",
        fresh && "shadow-[inset_0_0_0_1px_var(--wz-accent)]"
      )}
      data-testid={`store-${store.shopDomain}`}
    >
      <td>
        <Checkbox
          aria-label={`Select ${store.name}`}
          checked={selected}
          onCheckedChange={() => onToggle(store)}
        />
      </td>
      <td className="flex min-w-0 flex-col gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <button
            className="truncate text-left text-[14px] font-medium hover:underline"
            onClick={() => onOpen(store)}
            type="button"
          >
            {store.name}
          </button>
          {fresh ? <FreshTag /> : null}
        </span>
        <span className="text-wz-fg-4 truncate font-mono text-[12px]">
          {store.shopDomain}
        </span>
        <span
          className="text-wz-fg-5 truncate text-[12px] xl:hidden"
          suppressHydrationWarning
        >
          {store.apiVersion} · {activityOf(store)}
        </span>
      </td>
      <td>
        <EnvPill environment={store.environment} />
      </td>
      <td className="min-w-0">
        <StatusCell reconnecting={reconnecting} store={store} />
      </td>
      <td className="text-wz-fg-3 font-mono text-[13px] max-xl:hidden">
        {store.apiVersion}
      </td>
      <td
        className="text-wz-fg-3 truncate text-[13px] max-xl:hidden"
        suppressHydrationWarning
      >
        {activityOf(store)}
      </td>
      <td className="flex justify-end gap-1.5">
        {reconnectButton}
        <Button
          aria-label={`Edit ${store.name}`}
          className="h-[30px] px-2.5 max-xl:h-10 max-xl:px-3"
          onClick={() => onOpen(store)}
          variant="ghost"
        >
          <PencilLine aria-hidden="true" />
          Edit
        </Button>
      </td>
    </tr>
  );
}

/** The stores list of the board: a checkbox grid that scrolls sideways. */
function StoresTable({
  emptyMessage,
  freshIds,
  onClearFilters,
  onToggleAll,
  rows,
  selected,
  ...actions
}: RowActions & {
  emptyMessage: string | null;
  freshIds: ReadonlySet<string>;
  onClearFilters: () => void;
  onToggleAll: () => void;
  rows: readonly Store[];
  selected: ReadonlySet<string>;
}) {
  const chosen = rows.filter(({ id }) => selected.has(id)).length;
  return (
    <div className="border-wz-line-2 relative overflow-x-auto rounded-[12px] border">
      <table className="block border-collapse text-left xl:min-w-[900px]">
        <thead className="block">
          <tr
            className={cn(
              GRID,
              "bg-wz-subtle text-wz-fg-4 h-10 text-[12px] [&_th]:font-medium"
            )}
          >
            <th scope="col">
              <Checkbox
                aria-label="Select all stores"
                checked={rows.length > 0 && chosen === rows.length}
                disabled={rows.length === 0}
                indeterminate={chosen > 0 && chosen < rows.length}
                onCheckedChange={onToggleAll}
              />
            </th>
            <th scope="col">Store</th>
            <th scope="col">Environment</th>
            <th scope="col">Status</th>
            <th className="max-xl:hidden" scope="col">
              API version
            </th>
            <th className="max-xl:hidden" scope="col">
              Activity
            </th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="block">
          {rows.map((store) => (
            <StoreRow
              fresh={freshIds.has(store.id)}
              key={store.id}
              selected={selected.has(store.id)}
              store={store}
              {...actions}
            />
          ))}
        </tbody>
      </table>
      {emptyMessage ? (
        <div className="border-wz-raised flex flex-col items-center gap-2 border-t px-4 py-10 text-center xl:min-w-[900px]">
          <span className="text-wz-fg-3 text-[13px]">{emptyMessage}</span>
          <Button
            className="h-[30px]"
            onClick={onClearFilters}
            variant="secondary"
          >
            Clear filters
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function StoreCard({
  fresh,
  selected,
  selecting,
  store,
  ...actions
}: RowActions & {
  fresh: boolean;
  selected: boolean;
  selecting: boolean;
  store: Store;
}) {
  const { onOpen, onToggle } = actions;
  // Select mode hides the card's own actions.
  const { button: reconnectButton, reconnecting } = useReconnect(
    store,
    { ...actions, canManage: actions.canManage && !selecting },
    "h-8 w-full"
  );
  return (
    <ListCard
      data-testid={`store-${store.shopDomain}`}
      selected={selecting && selected}
    >
      <div className="flex items-center gap-3">
        {selecting ? (
          <CardCheck
            checked={selected}
            label={`Select ${store.name}`}
            onToggle={() => onToggle(store)}
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{store.name}</span>
            <EnvPill environment={store.environment} />
            {fresh ? <FreshTag /> : null}
          </span>
          <span className="text-wz-fg-4 truncate font-mono text-[12px]">
            {store.shopDomain}
          </span>
          <span
            className="text-wz-fg-4 flex flex-wrap items-center gap-x-1.5 text-[12.5px]"
            suppressHydrationWarning
          >
            <StatusCell reconnecting={reconnecting} store={store} />
            <span aria-hidden="true">·</span>
            <span className="font-mono text-[12px]">{store.apiVersion}</span>
            <span aria-hidden="true">·</span>
            {activityOf(store)}
          </span>
        </div>
        {selecting ? null : (
          <button
            aria-label={`Edit ${store.name}`}
            className="-mr-2 grid h-10 w-9 flex-none place-items-center"
            onClick={() => onOpen(store)}
            type="button"
          >
            <CardChevron />
          </button>
        )}
      </div>
      {reconnectButton}
    </ListCard>
  );
}

/** The stores list on phones: one card per store. */
function StoresCards({
  emptyMessage,
  freshIds,
  onClearFilters,
  rows,
  selected,
  selecting,
  ...actions
}: RowActions & {
  emptyMessage: string | null;
  freshIds: ReadonlySet<string>;
  onClearFilters: () => void;
  rows: readonly Store[];
  selected: ReadonlySet<string>;
  selecting: boolean;
}) {
  if (emptyMessage) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <span className="text-wz-fg-3 text-[13px]">{emptyMessage}</span>
        <Button onClick={onClearFilters} size="sm" variant="secondary">
          Clear filters
        </Button>
      </div>
    );
  }
  return (
    <CardList aria-label="Stores">
      {rows.map((store) => (
        <StoreCard
          fresh={freshIds.has(store.id)}
          key={store.id}
          selected={selected.has(store.id)}
          selecting={selecting}
          store={store}
          {...actions}
        />
      ))}
    </CardList>
  );
}

/**
 * The stores list: cards on phones, the table elsewhere, and skeleton rows
 * while it loads.
 */
export function StoresList({
  loading,
  onToggleAll,
  selecting,
  ...props
}: RowActions & {
  emptyMessage: string | null;
  freshIds: ReadonlySet<string>;
  loading: boolean;
  onClearFilters: () => void;
  onToggleAll: () => void;
  rows: readonly Store[];
  selected: ReadonlySet<string>;
  selecting: boolean;
}) {
  const phone = usePhone();
  if (loading) {
    return (
      <SkeletonRows
        columns={
          phone
            ? "minmax(0,1fr)"
            : "18px minmax(220px,2.4fr) 120px 180px 100px minmax(140px,1fr) 196px"
        }
        label="Loading stores"
      />
    );
  }
  return phone ? (
    <StoresCards selecting={selecting} {...props} />
  ) : (
    <StoresTable onToggleAll={onToggleAll} {...props} />
  );
}
