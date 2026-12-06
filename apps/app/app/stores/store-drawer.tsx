"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  ActionButton,
  Activity,
  Button,
  CopyAction,
  cn,
  ExternalLink,
  Input,
  KeyRound,
  Lock,
  RotateCcw,
  TAB_BUTTON,
  TAB_TRACK,
  TabThumb,
  Trash2,
  TriangleAlert,
  toast,
  useAction,
} from "@repo/design-system";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";
import { plural } from "../lib/format";
import { checkStore } from "./store-actions";
import { type StoreEditDraft, useStoreEditDraft } from "./store-edit-draft";
import {
  connectionLabel,
  ENVIRONMENT_OPTIONS,
  isWriteScope,
  lastCheckOf,
  latestVersion,
  type ShopifyApp,
  STATUS_LOOK,
  type Store,
  sortVersions,
  usesOwnWebhookSecret,
} from "./store-labels";

const VISIBLE_SCOPES = 8;
/** How long "Saved" stays before the drawer closes. */
const SAVED_HOLD_MS = 700;

type StoreSecret = "accessToken" | "webhookSecret";

const fetchSecret = async (store: Store, secret: StoreSecret) =>
  (await apiClient.shopifyStores.revealSecret({ secret, storeId: store.id }))
    .data.value;

/**
 * Writes the secret to the clipboard without ever rendering it. The clipboard
 * item is created during the click, so browsers that need a user gesture
 * (Safari) still accept a value that arrives later.
 */
const writeSecretToClipboard = async (store: Store, secret: StoreSecret) => {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
    const blob = fetchSecret(store, secret).then(
      (value) => new Blob([value], { type: "text/plain" })
    );
    await navigator.clipboard.write([
      new ClipboardItem({ "text/plain": blob }),
    ]);
    return;
  }
  await navigator.clipboard.writeText(await fetchSecret(store, secret));
};

const READ_BOX =
  "bg-wz-panel border-wz-line-2 flex items-center rounded-[8px] border px-2.5";

const FieldTitle = ({ children }: { children: ReactNode }) => (
  <span className="text-[13px] font-medium">{children}</span>
);

const StatusPill = ({ store }: { store: Store }) => {
  const look = STATUS_LOOK[store.status];
  return (
    <span
      className="inline-flex h-[22px] flex-none items-center gap-1.5 rounded-full pr-[9px] pl-2 text-[12px] font-medium whitespace-nowrap"
      style={{
        background: `color-mix(in srgb, ${look.tint} 12%, transparent)`,
        color: look.fg,
      }}
    >
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full"
        style={{ background: look.dot }}
      />
      {look.label}
    </span>
  );
};

const DrawerHeader = ({
  onClose,
  store,
}: {
  onClose: () => void;
  store: Store;
}) => (
  <div className="border-wz-line-2 flex items-start gap-3 border-b px-[18px] pt-[18px] pb-3.5">
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2">
        <SheetTitle className="truncate">{store.name}</SheetTitle>
        <StatusPill store={store} />
      </div>
      <div className="text-wz-fg-3 flex items-center gap-1.5 text-[13px]">
        <span className="min-w-0 truncate font-mono text-[12.5px]">
          {store.shopDomain}
        </span>
        <CopyAction
          className="size-6 rounded-[6px] [&_svg]:size-3.5"
          iconOnly
          label="Copy domain"
          onCopy={() => navigator.clipboard.writeText(store.shopDomain)}
          variant="ghost"
        />
        <a
          aria-label="Open the store’s admin"
          className="text-wz-fg-3 hover:bg-wz-hover hover:text-wz-fg grid size-6 place-items-center rounded-[6px]"
          href={`https://${store.shopDomain}/admin`}
          rel="noreferrer"
          target="_blank"
        >
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      </div>
    </div>
    <Button
      aria-label="Close"
      className="size-[30px]"
      onClick={onClose}
      size="icon-sm"
      variant="ghost"
    >
      <span aria-hidden="true" className="text-[17px] leading-none">
        ×
      </span>
    </Button>
  </div>
);

const ReconnectNotice = ({
  canManage,
  onReconnect,
  store,
}: {
  canManage: boolean;
  onReconnect: () => void;
  store: Store;
}) => {
  if (
    store.status !== "RECONNECT_REQUIRED" &&
    store.status !== "DISCONNECTED"
  ) {
    return null;
  }
  const disconnected = store.status === "DISCONNECTED";
  let detail =
    "Shopify refused the store’s credentials. Paste a new access token below, or reconnect through the app.";
  if (disconnected) {
    detail =
      "Its tokens were removed. Reconnect it to run queries and flows again.";
  } else if (store.strategy !== "STATIC_TOKEN") {
    detail = `${store.lastHealthCheckError ?? "Shopify refused the store’s credentials."} Reconnect it through its app.`;
  }
  return (
    <div
      className="flex items-start gap-2.5 rounded-[10px] border p-3 text-[13px]"
      style={{
        background: "color-mix(in srgb, var(--wz-amber) 7%, transparent)",
        borderColor: "color-mix(in srgb, var(--wz-amber) 25%, transparent)",
      }}
    >
      <TriangleAlert
        aria-hidden="true"
        className="text-wz-amber mt-px size-4 flex-none"
      />
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-wz-amber-2 font-medium">
          {disconnected ? "Disconnected." : "Reconnect required."}
        </span>
        <span className="text-wz-fg-3">{detail}</span>
      </span>
      {canManage ? (
        <Button
          className="h-[30px]"
          onClick={onReconnect}
          type="button"
          variant="secondary"
        >
          Reconnect
        </Button>
      ) : null}
    </div>
  );
};

const NameField = ({
  canManage,
  draft,
  store,
}: {
  canManage: boolean;
  draft: StoreEditDraft;
  store: Store;
}) => {
  const id = useId();
  const empty = !(draft.resetName || draft.values.name.trim());
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-3 text-[13px] font-medium">
        <label htmlFor={id}>Store name</label>
        {canManage && store.nameCustomized ? (
          <button
            className="text-wz-accent-2 hover:text-wz-accent-3 inline-flex items-center gap-1.5 text-[13px] font-medium"
            onClick={() => draft.setResetName(!draft.resetName)}
            type="button"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            {draft.resetName ? "Keep my name" : "Use the Shopify name"}
          </button>
        ) : null}
      </span>
      <Input
        aria-invalid={empty}
        className="h-9"
        disabled={!canManage}
        id={id}
        maxLength={120}
        onChange={(event) => draft.change("name", event.target.value)}
        placeholder={
          draft.resetName ? "The name Shopify reports" : "Store name"
        }
        value={draft.resetName ? "" : draft.values.name}
      />
      {empty ? (
        <span className="text-wz-red-3 text-[12.5px]">Enter a store name.</span>
      ) : null}
    </div>
  );
};

const DomainField = ({
  canManage,
  draft,
  store,
}: {
  canManage: boolean;
  draft: StoreEditDraft;
  store: Store;
}) => {
  const id = useId();
  const editable = canManage && store.strategy === "STATIC_TOKEN";
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[13px] font-medium" htmlFor={id}>
        Store domain
      </label>
      {editable ? (
        <Input
          className="h-9 font-mono text-[12.5px]"
          id={id}
          onChange={(event) => draft.change("shopDomain", event.target.value)}
          spellCheck={false}
          value={draft.values.shopDomain}
        />
      ) : (
        <span
          className={cn(READ_BOX, "text-wz-fg-3 h-9 font-mono text-[12.5px]")}
          id={id}
        >
          {store.shopDomain}
        </span>
      )}
      <span className="text-wz-fg-4 text-[12px]">
        {editable
          ? "Shopify checks the new domain with the access token before it’s saved."
          : "The domain can’t change. Connect the store again to move it."}
      </span>
    </div>
  );
};

const EnvironmentTabs = ({
  disabled,
  draft,
}: {
  disabled: boolean;
  draft: StoreEditDraft;
}) => {
  const index = ENVIRONMENT_OPTIONS.findIndex(
    ({ value }) => value === draft.values.environment
  );
  return (
    <div className="flex flex-col gap-1.5">
      <FieldTitle>Environment</FieldTitle>
      <div aria-label="Environment" className={TAB_TRACK} role="tablist">
        <TabThumb count={ENVIRONMENT_OPTIONS.length} index={index} />
        {ENVIRONMENT_OPTIONS.map((option, position) => (
          <button
            aria-selected={position === index}
            className={cn(TAB_BUTTON, "h-7 px-2.5 text-[13px]")}
            disabled={disabled}
            key={option.value}
            onClick={() => draft.change("environment", option.value)}
            role="tab"
            type="button"
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
};

/** The Admin API versions Shopify offers, newest first, with the current one. */
const useVersions = (store: Store) =>
  useQuery({
    enabled: store.status === "CONNECTED",
    queryFn: async () =>
      (await apiClient.shopifyStores.versions({ storeId: store.id })).data,
    queryKey: ["store-api-versions", store.id],
    staleTime: 10 * 60_000,
  });

const ApiVersionField = ({
  disabled,
  draft,
  store,
}: {
  disabled: boolean;
  draft: StoreEditDraft;
  store: Store;
}) => {
  const id = useId();
  const versions = useVersions(store).data;
  const handles = sortVersions(versions?.versions ?? []);
  const value = draft.values.apiVersion;
  const options = handles.some(({ handle }) => handle === value)
    ? handles
    : [{ displayName: value, handle: value, supported: true }, ...handles];
  const newest = latestVersion(handles);
  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-[13px] font-medium" htmlFor={id}>
        API version
      </label>
      <select
        className="bg-wz-panel border-wz-border text-wz-fg focus-visible:border-wz-accent h-9 w-full min-w-0 rounded-[8px] border px-2 text-[13px] outline-none disabled:opacity-60"
        disabled={disabled || !draft.canEditVersion}
        id={id}
        onChange={(event) => draft.change("apiVersion", event.target.value)}
        value={value}
      >
        {options.map((option) => {
          let note = "";
          if (option.handle === newest) {
            note = " · latest";
          } else if (!option.supported) {
            note = " · unsupported";
          }
          return (
            <option key={option.handle} value={option.handle}>
              {option.handle}
              {note}
            </option>
          );
        })}
      </select>
    </div>
  );
};

const HealthCheck = ({
  onChecked,
  store,
}: {
  onChecked: () => void;
  store: Store;
}) => {
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const last = lastCheckOf(store);
  const action = useAction({
    failure: (cause) => ({
      description: getApiErrorMessage(cause, "Try again."),
      title: `Health check failed for ${store.name}`,
    }),
    onDone: (checked: Store) => {
      setNote({
        ok: true,
        text: `Healthy · ${plural(checked.scopes.length, "scope")} granted`,
      });
      onChecked();
    },
    run: async () => {
      setNote(null);
      try {
        return await checkStore(store);
      } catch (cause) {
        setNote({
          ok: false,
          text: `Health check failed · ${getApiErrorMessage(cause, "no answer")}`,
        });
        onChecked();
        throw cause;
      }
    },
  });
  let dot = "var(--wz-fg-6)";
  if (last.tone === "passed") {
    dot = "var(--wz-green)";
  } else if (last.tone === "failed") {
    dot = "var(--wz-red)";
  }
  const unavailable =
    store.status === "DISCONNECTED" || store.status === "PENDING";
  return (
    <div className="flex flex-col gap-1.5">
      <FieldTitle>Health check</FieldTitle>
      <div className="flex gap-1.5">
        <span
          className={cn(
            READ_BOX,
            "text-wz-fg-2 h-[34px] min-w-0 flex-1 gap-2 text-[13px]"
          )}
        >
          <span
            aria-hidden="true"
            className="size-[7px] flex-none rounded-full"
            style={{ background: dot }}
          />
          <span className="truncate">{last.label}</span>
        </span>
        <ActionButton
          action={action}
          className="h-[34px] min-w-[116px]"
          disabled={unavailable || action.busy}
          doneLabel="Checked"
          pendingLabel="Checking…"
          variant="secondary"
        >
          <Activity aria-hidden="true" />
          Check now
        </ActionButton>
      </div>
      {note ? (
        <span
          className={cn(
            "wz-up text-[12.5px]",
            note.ok ? "text-wz-green-2" : "text-wz-red-3"
          )}
        >
          {note.text}
        </span>
      ) : null}
    </div>
  );
};

const SECRET_LABELS: Record<StoreSecret, string> = {
  accessToken: "Access token",
  webhookSecret: "Webhook secret",
};

const SecretRow = ({
  canManage,
  draft,
  error,
  masked,
  placeholder,
  replaceable,
  saved,
  secret,
  store,
}: {
  canManage: boolean;
  draft: StoreEditDraft;
  error?: string | undefined;
  masked: string;
  placeholder: string;
  replaceable: boolean;
  /** Whether a value is stored that can be copied. */
  saved: boolean;
  secret: StoreSecret;
  store: Store;
}) => {
  const [replacing, setReplacing] = useState(false);
  const label = SECRET_LABELS[secret];
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-baseline gap-2.5 text-[13px] font-medium">
        <span>{label}</span>
        {error ? (
          <span className="text-wz-red-3 text-[12.5px] font-normal">
            {error}
          </span>
        ) : null}
      </span>
      {replacing ? (
        <div className="wz-up flex gap-1.5">
          <Input
            aria-label={label}
            autoComplete="off"
            autoFocus
            className="h-9 flex-1 font-mono text-[12.5px]"
            onChange={(event) => draft.change(secret, event.target.value)}
            placeholder={placeholder}
            type="password"
            value={draft.values[secret]}
          />
          <Button
            className="h-9"
            onClick={() => {
              draft.change(secret, "");
              setReplacing(false);
            }}
            type="button"
            variant="ghost"
          >
            Keep current
          </Button>
        </div>
      ) : (
        <div className="flex gap-1.5">
          <span
            className={cn(
              READ_BOX,
              "text-wz-fg-3 h-[34px] flex-1 gap-2 font-mono text-[12.5px]"
            )}
          >
            <Lock aria-hidden="true" className="size-3.5 flex-none" />
            {masked}
          </span>
          {canManage && saved ? (
            <CopyAction
              className="h-[34px] min-w-[84px] text-[13px]"
              label={`Copy ${label.toLowerCase()}`}
              onCopy={() => writeSecretToClipboard(store, secret)}
              variant="secondary"
            />
          ) : null}
          {canManage && replaceable ? (
            <Button
              aria-label={`Replace ${label.toLowerCase()}`}
              className="h-[34px]"
              onClick={() => setReplacing(true)}
              type="button"
              variant="secondary"
            >
              Replace
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
};

const Secrets = ({
  canManage,
  draft,
  store,
}: {
  canManage: boolean;
  draft: StoreEditDraft;
  store: Store;
}) => {
  const ownToken = store.strategy === "STATIC_TOKEN";
  const disconnected = store.status === "DISCONNECTED";
  let tokenMask = "Managed by the Shopify app";
  if (disconnected) {
    tokenMask = "Removed when disconnected";
  } else if (ownToken) {
    tokenMask = "shpat_••••••••••••••••";
  }
  return (
    <>
      <SecretRow
        canManage={canManage}
        draft={draft}
        error={
          store.status === "RECONNECT_REQUIRED"
            ? "Rejected by Shopify"
            : undefined
        }
        masked={tokenMask}
        placeholder="Paste Admin API access token"
        replaceable={ownToken}
        saved={!disconnected}
        secret="accessToken"
        store={store}
      />
      {usesOwnWebhookSecret(store) ? (
        <SecretRow
          canManage={canManage}
          draft={draft}
          error={store.hasWebhookSecret ? undefined : "Missing"}
          masked={store.hasWebhookSecret ? "••••••••••••••••" : "Not set"}
          placeholder="Paste webhook signing secret"
          replaceable
          saved={store.hasWebhookSecret}
          secret="webhookSecret"
          store={store}
        />
      ) : null}
    </>
  );
};

const Scopes = ({ store }: { store: Store }) => {
  const [all, setAll] = useState(false);
  const shown = all ? store.scopes : store.scopes.slice(0, VISIBLE_SCOPES);
  return (
    <div className="border-wz-active flex flex-col gap-2.5 border-t pt-3.5">
      <span className="flex items-center gap-2">
        <span className="text-[14px] font-semibold">Access scopes</span>
        <span className="text-wz-fg-4 text-[12.5px]">
          {store.scopes.length} granted
        </span>
      </span>
      <div className="flex flex-wrap gap-1.5">
        {shown.map((scope) => (
          <span
            className={cn(
              "bg-wz-raised inline-flex h-[22px] items-center rounded-[6px] px-[7px] font-mono text-[11.5px]",
              isWriteScope(scope) ? "text-wz-amber-2" : "text-wz-fg-2"
            )}
            key={scope}
          >
            {scope}
          </span>
        ))}
        {store.scopes.length > VISIBLE_SCOPES ? (
          <button
            className="text-wz-accent-2 hover:text-wz-accent-3 h-[22px] text-[12.5px]"
            onClick={() => setAll((current) => !current)}
            type="button"
          >
            {all
              ? "Show less"
              : `+${store.scopes.length - VISIBLE_SCOPES} more`}
          </button>
        ) : null}
        {store.scopes.length === 0 ? (
          <span className="text-wz-fg-4 text-[12.5px]">None recorded.</span>
        ) : null}
      </div>
      <span className="text-wz-fg-4 text-[12px]">
        Granted when the app was installed. Change them in the app’s settings in
        Shopify.
      </span>
    </div>
  );
};

const Footer = ({
  canManage,
  draft,
  onClose,
  onDeleted,
  onSaved,
  store,
}: {
  canManage: boolean;
  draft: StoreEditDraft;
  onClose: () => void;
  onDeleted: () => Promise<void>;
  onSaved: () => Promise<void>;
  store: Store;
}) => {
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const save = useAction({
    failure: (cause) => ({
      description: getApiErrorMessage(
        cause,
        "Your changes are kept. Try again."
      ),
      title: `Couldn't save ${store.name}`,
    }),
    holdMs: SAVED_HOLD_MS,
    onDone: () => {
      setTimeout(onClose, SAVED_HOLD_MS);
    },
    run: async () => {
      await draft.persist();
      await onSaved();
    },
  });
  const remove = async () => {
    setDeleting(true);
    try {
      await apiClient.shopifyStores.remove({ storeId: store.id });
      toast.success(`${store.name} deleted`, {
        description:
          "Its credentials and run history were removed. Flows that targeted it stop running.",
      });
      onClose();
      await onDeleted();
    } catch (cause) {
      toast.error(`Couldn't delete ${store.name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
    } finally {
      setDeleting(false);
    }
  };

  if (!canManage) {
    return (
      <SheetFooter>
        <Button onClick={onClose} variant="ghost">
          Close
        </Button>
      </SheetFooter>
    );
  }
  if (asking) {
    return (
      <SheetFooter>
        <span
          className="wz-up text-wz-red-5 min-w-0 flex-1 text-[13px] leading-[1.4]"
          role="alert"
        >
          Delete{" "}
          <span className="text-wz-red-6 font-semibold">{store.name}</span>?
          Flows that target it stop running.
        </span>
        <Button
          disabled={deleting}
          onClick={() => setAsking(false)}
          variant="ghost"
        >
          Keep
        </Button>
        <Button
          aria-busy={deleting}
          disabled={deleting}
          onClick={remove}
          variant="danger"
        >
          <Trash2 aria-hidden="true" />
          Delete store
        </Button>
      </SheetFooter>
    );
  }
  return (
    <SheetFooter>
      <Button
        className="text-wz-red-3 mr-auto px-2.5"
        disabled={save.busy}
        onClick={() => setAsking(true)}
        variant="ghost"
      >
        <Trash2 aria-hidden="true" />
        Delete
      </Button>
      <Button disabled={save.busy} onClick={onClose} variant="ghost">
        Cancel
      </Button>
      <ActionButton
        action={save}
        className="min-w-[132px] px-3.5"
        disabled={
          save.busy ||
          !draft.dirty ||
          Boolean(draft.validationError) ||
          !(draft.resetName || draft.values.name.trim())
        }
        doneLabel="Saved"
        pendingLabel="Saving…"
      >
        Save changes
      </ActionButton>
    </SheetFooter>
  );
};

interface DrawerProps {
  apps: readonly ShopifyApp[];
  canManage: boolean;
  onClose: () => void;
  onDeleted: () => Promise<void>;
  onReconnect: (store: Store) => void;
  onRefresh: () => Promise<void>;
  store: Store | null;
}

/** A store's settings, credentials and scopes, in a right drawer. */
export function StoreDrawer({ store, ...props }: DrawerProps) {
  // Keep the contents mounted until the slide out finishes.
  const [lastStore, setLastStore] = useState(store);
  if (store && store !== lastStore) {
    setLastStore(store);
  }
  const shown = store ?? lastStore;
  return (
    <Sheet
      onOpenChange={(next) => (next ? null : props.onClose())}
      onOpenChangeComplete={(open) => {
        if (!open) {
          setLastStore(null);
        }
      }}
      open={store !== null}
    >
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[min(520px,calc(100%-16px))]"
        showCloseButton={false}
        side="right"
      >
        {shown ? <OpenDrawer key={shown.id} {...props} store={shown} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function OpenDrawer({
  apps,
  canManage,
  onClose,
  onDeleted,
  onReconnect,
  onRefresh,
  store,
}: Omit<DrawerProps, "store"> & { store: Store }) {
  const draft = useStoreEditDraft(store);
  const switchedToProduction =
    draft.values.environment === "PROD" && store.environment !== "PROD";
  return (
    <>
      <DrawerHeader onClose={onClose} store={store} />
      <SheetBody>
        <ReconnectNotice
          canManage={canManage}
          onReconnect={() => onReconnect(store)}
          store={store}
        />
        <div className="flex flex-col gap-3.5">
          <NameField canManage={canManage} draft={draft} store={store} />
          <DomainField canManage={canManage} draft={draft} store={store} />
          <div className="grid grid-cols-[auto_1fr] items-end gap-3.5">
            <EnvironmentTabs disabled={!canManage} draft={draft} />
            <ApiVersionField
              disabled={!canManage}
              draft={draft}
              store={store}
            />
          </div>
          {switchedToProduction ? (
            <span className="text-wz-red-3 -mt-1.5 text-[12.5px]">
              Production: flows and GraphQL mutations run against live data on
              this store.
            </span>
          ) : null}
          {draft.validationError && draft.dirty ? (
            <span className="text-wz-red-3 -mt-1.5 text-[12.5px]">
              {draft.validationError}
            </span>
          ) : null}
          <div className="flex flex-col gap-1">
            <FieldTitle>Connection</FieldTitle>
            <span className="text-wz-fg-2 flex items-center gap-1.5 text-[13px]">
              <KeyRound aria-hidden="true" className="text-wz-fg-4 size-3.5" />
              {connectionLabel(store, apps)}
            </span>
          </div>
          <HealthCheck onChecked={onRefresh} store={store} />
          <Secrets canManage={canManage} draft={draft} store={store} />
        </div>
        <Scopes store={store} />
      </SheetBody>
      <Footer
        canManage={canManage}
        draft={draft}
        onClose={onClose}
        onDeleted={onDeleted}
        onSaved={onRefresh}
        store={store}
      />
    </>
  );
}
