"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Activity,
  Button,
  buttonVariants,
  CopyAction,
  cn,
  EnvTag,
  ExternalLink,
  InlineAlert,
  KeyRound,
  LoaderCircle,
  StatusBadge,
  toast,
  X,
} from "@repo/design-system";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { formatDateTime, plural } from "../lib/format";
import { queryKeys } from "../lib/queries";
import { ApiVersionSetting } from "./store-api-version";
import { StoreDetailsForm, WebhookSecretField } from "./store-details-form";
import { useStoreEditDraft } from "./store-edit-draft";
import {
  isWriteScope,
  reconnectHref,
  STRATEGY_ICONS,
  STRATEGY_LABELS,
  type Store,
  usesOwnWebhookSecret,
} from "./store-labels";

const VISIBLE_SCOPES = 10;

export { ENVIRONMENT_OPTIONS } from "./store-labels";

const Fact = ({ children, label }: { children: ReactNode; label: string }) => (
  <div className="min-w-0 bg-card px-3.5 py-3">
    <div className="mb-2 text-muted-foreground text-xs leading-none">
      {label}
    </div>
    <div className="font-medium text-sm leading-[1.3]">{children}</div>
  </div>
);

const Section = ({
  aside,
  children,
  title,
}: {
  aside?: ReactNode;
  children: ReactNode;
  title: string;
}) => (
  <section className="flex flex-col gap-2.5">
    <div className="flex items-center gap-2">
      <h3 className="flex-1 font-semibold text-base leading-[1.2]">{title}</h3>
      {aside}
    </div>
    {children}
  </section>
);

/** Starts a health check and says how it went. */
export const useHealthCheck = (organizationId: string | null) => {
  const queryClient = useQueryClient();
  const [checking, setChecking] = useState<string | null>(null);
  const check = (store: Store) => {
    setChecking(store.id);
    toast.promise(
      async () => {
        const { data } = await apiClient.shopifyStores.checkHealth({
          storeId: store.id,
        });
        await queryClient.invalidateQueries({
          queryKey: queryKeys.stores(organizationId),
        });
        if (!data.ok) {
          throw new Error(data.error ?? `${store.name} did not answer.`);
        }
        return data.store;
      },
      {
        error: (cause) => ({
          description: getApiErrorMessage(cause, "Try again."),
          message: "Health check failed",
        }),
        finally: () => setChecking(null),
        loading: "Checking store health…",
        success: (updatedStore) => ({
          description: `${store.name} · ${plural(updatedStore.scopes.length, "scope")} granted`,
          message: "Store is healthy",
        }),
      }
    );
  };
  return { check, checking };
};

const DrawerHeader = ({
  onClose,
  store,
}: {
  onClose: () => void;
  store: Store;
}) => (
  <div className="flex items-start gap-3 border-border border-b px-5 pt-[18px] pb-4">
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-2">
        <SheetTitle className="truncate font-semibold text-base leading-[1.25] tracking-[-0.01em]">
          {store.name}
        </SheetTitle>
        <EnvTag environment={store.environment} />
      </div>
      <SheetDescription className="flex items-center gap-1.5 text-muted-foreground text-sm tabular-nums leading-[1.4]">
        <span className="wrap-anywhere min-w-0">{store.shopDomain}</span>
        <CopyAction
          iconOnly
          label="Copy domain"
          onCopy={() => navigator.clipboard.writeText(store.shopDomain)}
        />
        <a
          aria-label="Open the store's admin"
          className="text-muted-foreground hover:text-foreground"
          href={`https://${store.shopDomain}/admin`}
          rel="noreferrer"
          target="_blank"
        >
          <ExternalLink className="size-[13px]" />
        </a>
      </SheetDescription>
    </div>
    <Button
      aria-label="Close"
      className="text-muted-foreground"
      onClick={onClose}
      size="icon-sm"
      variant="ghost"
    >
      <X className="size-[17px]" />
    </Button>
  </div>
);

const ReconnectAlert = ({
  canManage,
  store,
}: {
  canManage: boolean;
  store: Store;
}) => {
  if (store.status !== "RECONNECT_REQUIRED") {
    return null;
  }
  return (
    <InlineAlert icon={<KeyRound />} title="Reconnect required." tone="warning">
      {store.lastHealthCheckError ?? "Shopify refused the store's credentials."}{" "}
      Flows targeting this store will fail until it's reconnected.
      {canManage ? (
        <div className="mt-2.5">
          <Link
            className={cn(
              buttonVariants({ size: "sm" }),
              "border-[#6a490c] bg-[#6a490c] hover:bg-[#6a490c]/90"
            )}
            href={reconnectHref(store)}
          >
            Reconnect
          </Link>
        </div>
      ) : null}
    </InlineAlert>
  );
};

const ScopesSection = ({ store }: { store: Store }) => {
  const [allScopes, setAllScopes] = useState(false);
  const scopes = allScopes
    ? store.scopes
    : store.scopes.slice(0, VISIBLE_SCOPES);
  return (
    <Section
      aside={
        <span className="font-medium text-muted-foreground text-xs tabular-nums">
          {store.scopes.length} granted
        </span>
      }
      title="Access scopes"
    >
      <div className="flex flex-wrap gap-[5px]">
        {scopes.map((scope) => (
          <span
            className={cn(
              "rounded border px-[7px] py-[5px] font-medium text-xs tabular-nums leading-none",
              isWriteScope(scope)
                ? "border-[oklch(0.9_0.05_60)] bg-[oklch(0.96_0.03_60)] text-[oklch(0.42_0.1_55)]"
                : "border-border bg-sunken text-foreground-2"
            )}
            key={scope}
          >
            {scope}
          </span>
        ))}
        {store.scopes.length > VISIBLE_SCOPES ? (
          <Button
            className="h-auto rounded border-dashed px-2 py-[5px] font-medium text-accent-ink text-xs"
            onClick={() => setAllScopes((current) => !current)}
            type="button"
            variant="outline"
          >
            {allScopes
              ? "Show less"
              : `+${store.scopes.length - VISIBLE_SCOPES} more`}
          </Button>
        ) : null}
        {store.scopes.length === 0 ? (
          <span className="text-muted-foreground text-xs">None recorded.</span>
        ) : null}
      </div>
    </Section>
  );
};

/**
 * A store's health, connection settings and granted scopes,
 * in a right sheet.
 */
interface DrawerProps {
  canManage: boolean;
  checking: boolean;
  confirmation: ReactNode;
  onCheck: () => void;
  onClose: () => void;
  onDelete: (store: Store) => void;
  onRefresh: () => void;
  store: Store | null;
}

export function StoreDrawer({ store, ...props }: DrawerProps) {
  // Keep the form and its contents mounted until the slide out finishes.
  const [lastStore, setLastStore] = useState(store);
  if (store && store !== lastStore) {
    setLastStore(store);
  }
  const displayedStore = store ?? lastStore;
  return displayedStore ? (
    <OpenStoreDrawer
      {...props}
      key={displayedStore.id}
      onExited={() => setLastStore(null)}
      open={store !== null}
      store={displayedStore}
    />
  ) : null;
}

function OpenStoreDrawer({
  open,
  onExited,
  canManage,
  checking,
  confirmation,
  onCheck,
  onClose,
  onDelete,
  onRefresh,
  store,
}: Omit<DrawerProps, "store"> & {
  store: Store;
  open: boolean;
  onExited: () => void;
}) {
  const draft = useStoreEditDraft(store, onRefresh, onClose);
  const close = () => {
    if (!draft.saving) {
      onClose();
    }
  };
  return (
    <Sheet
      onOpenChange={(next) => (next ? null : close())}
      onOpenChangeComplete={(shown) => {
        if (!(shown || open)) {
          onExited();
        }
      }}
      open={open}
    >
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[calc(100%_-_1rem)] data-[side=right]:sm:max-w-[500px]"
        showCloseButton={false}
        side="right"
      >
        <DrawerHeader onClose={close} store={store} />
        <form
          className="flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto px-5 pt-[18px] pb-6"
          id="edit-store-settings"
          onSubmit={(event) => {
            event.preventDefault();
            if (canManage) {
              draft.save();
            }
          }}
        >
          <ReconnectAlert canManage={canManage} store={store} />
          <div className="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-menu border border-border bg-border">
            <Fact label="Status">
              <StatusBadge status={store.status} />
            </Fact>
            <Fact label="Last health check">
              {store.lastHealthCheckAt
                ? formatDateTime(store.lastHealthCheckAt)
                : "Not run yet"}
            </Fact>
            <Fact label="Connection">
              <span className="flex items-center gap-1.5 [&_svg]:size-3.5 [&_svg]:text-muted-foreground">
                {STRATEGY_ICONS[store.strategy]}
                {STRATEGY_LABELS[store.strategy]}
              </span>
            </Fact>
            <Fact label="API version">
              {canManage ? (
                <ApiVersionSetting draft={draft} />
              ) : (
                <span className="tabular-nums">{store.apiVersion}</span>
              )}
            </Fact>
          </div>
          <Button
            className="shrink-0 self-start"
            disabled={
              draft.saving ||
              checking ||
              store.status === "DISCONNECTED" ||
              store.status === "PENDING"
            }
            onClick={onCheck}
            type="button"
            variant="outline"
          >
            {checking ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <Activity />
            )}
            {checking ? "Checking…" : "Check health now"}
          </Button>
          {canManage ? <StoreDetailsForm draft={draft} store={store} /> : null}
          {usesOwnWebhookSecret(store) ? (
            <WebhookSecretField
              canManage={canManage}
              draft={draft}
              store={store}
            />
          ) : null}
          <ScopesSection store={store} />
        </form>
        <footer className="shrink-0 border-border border-t px-5 py-4">
          {canManage && draft.validationError ? (
            <p className="mb-2 text-destructive text-xs" role="status">
              {draft.validationError}
            </p>
          ) : null}
          <div className="flex gap-2.5">
            {canManage ? (
              <Button
                className="flex-1"
                disabled={!draft.canSave}
                form="edit-store-settings"
                type="submit"
              >
                {draft.saving ? "Saving…" : "Save Changes"}
              </Button>
            ) : null}
            <Button disabled={draft.saving} onClick={close} variant="outline">
              {canManage ? "Cancel" : "Close"}
            </Button>
          </div>
          {canManage ? (
            <Button
              className="mt-2.5 w-full"
              disabled={draft.saving}
              onClick={() => onDelete(store)}
              type="button"
              variant="destructive"
            >
              <span className="truncate">Delete {store.name}…</span>
            </Button>
          ) : null}
        </footer>
        {confirmation}
      </SheetContent>
    </Sheet>
  );
}
