"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  CardList,
  CircleAlert,
  CopyAction,
  choiceCard,
  cn,
  ErrorAlert,
  Info,
  Input,
  KeyRound,
  ListCard,
  LoaderCircle,
  Lock,
  PageFrame,
  PageTitle,
  Plus,
  ReadOnlyBanner,
  Shimmer,
  toast,
  usePhone,
} from "@repo/design-system";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { useActiveOrganization } from "../../lib/active-organization";
import { plural } from "../../lib/format";
import { usePermissions } from "../../lib/permissions";
import { useShopifyApps } from "../../lib/queries";
import { ShopifyAppUrls } from "../shopify-app-urls";
import type { ShopifyApp } from "../store-labels";
import { StoresTabs } from "../stores-tabs";

type TokenMode = ShopifyApp["tokenMode"];

const DEV_DASHBOARD_URL = "https://dev.shopify.com/dashboard";

// Below 1280px the scopes column goes; the stores count stays.
const GRID =
  "grid grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1.6fr)_80px_172px] items-center gap-3 px-4 max-xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_auto_72px_auto]";

const TOKEN_MODES: {
  description: string;
  label: string;
  tip?: string;
  value: TokenMode;
}[] = [
  {
    description:
      "Rotated automatically with a refresh token. Required for newer apps.",
    label: "Expiring offline tokens",
    tip: "Recommended",
    value: "EXPIRING",
  },
  {
    description:
      "Only for eligible older apps. New apps require expiring tokens.",
    label: "Non-expiring offline tokens",
    value: "NON_EXPIRING",
  },
];

const MODE_CHIPS: Record<TokenMode, { label: string; style: string }> = {
  EXPIRING: {
    label: "Expiring · rotates",
    style:
      "text-wz-accent-3 bg-[color-mix(in_srgb,var(--wz-accent)_12%,transparent)]",
  },
  NON_EXPIRING: { label: "Non-expiring", style: "text-wz-fg-3 bg-wz-raised" },
};

interface AppForm {
  clientId: string;
  clientSecret: string;
  installLink: string;
  name: string;
  scopes: string;
  tokenMode: TokenMode;
}

const EMPTY_FORM: AppForm = {
  clientId: "",
  clientSecret: "",
  installLink: "",
  name: "",
  scopes: "",
  tokenMode: "EXPIRING",
};

const SCOPE_SEPARATOR = /[\s,]+/;
const parseScopes = (value: string) =>
  value
    .split(SCOPE_SEPARATOR)
    .map((scope) => scope.trim())
    .filter(Boolean);

const toForm = (app: ShopifyApp): AppForm => ({
  clientId: app.clientId,
  clientSecret: "",
  installLink: app.installLink ?? "",
  name: app.name,
  scopes: app.scopes.join(", "),
  tokenMode: app.tokenMode,
});

const scopeSummary = (scopes: readonly string[]) =>
  scopes.length > 2
    ? `${scopes.slice(0, 2).join(", ")}  +${scopes.length - 2}`
    : scopes.join(", ");

const Field = ({
  children,
  error,
  hint,
  htmlFor,
  label,
}: {
  children: ReactNode;
  error?: string | undefined;
  hint?: ReactNode;
  htmlFor: string;
  label: ReactNode;
}) => (
  <div className="flex flex-col gap-1.5">
    <label className="text-[13px] font-medium" htmlFor={htmlFor}>
      {label}
    </label>
    {children}
    {error ? (
      <span className="text-wz-red-3 text-[12px]" role="alert">
        {error}
      </span>
    ) : null}
    {hint && !error ? (
      <span className="text-wz-fg-4 text-[12px]">{hint}</span>
    ) : null}
  </div>
);

const TokenModePicker = ({
  onChange,
  value,
}: {
  onChange: (mode: TokenMode) => void;
  value: TokenMode;
}) => (
  <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
    <legend className="mb-2 p-0 text-[13px] font-medium">Token mode</legend>
    {TOKEN_MODES.map((mode) => {
      const on = mode.value === value;
      return (
        <button
          aria-pressed={on}
          className={cn(
            choiceCard(on),
            "flex items-start gap-2.5 rounded-[10px] p-3 text-left"
          )}
          key={mode.value}
          onClick={() => onChange(mode.value)}
          type="button"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 size-4 flex-none rounded-full"
            style={{
              boxShadow: on
                ? "inset 0 0 0 5px var(--wz-pri)"
                : "inset 0 0 0 1px var(--wz-faint)",
            }}
          />
          <span className="flex flex-1 flex-col gap-0.5">
            <span className="flex items-center gap-2 font-medium">
              {mode.label}
              {mode.tip ? (
                <span className="text-wz-accent-3 inline-flex h-5 items-center rounded-full bg-[color-mix(in_srgb,var(--wz-accent)_14%,transparent)] px-[7px] text-[11px] font-medium">
                  {mode.tip}
                </span>
              ) : null}
            </span>
            <span className="text-wz-fg-3 text-[13px]">{mode.description}</span>
          </span>
        </button>
      );
    })}
  </fieldset>
);

const formErrors = (form: AppForm, editing: boolean) => ({
  clientId: form.clientId.trim()
    ? ""
    : "Paste the client ID from the Dev Dashboard.",
  clientSecret:
    editing || form.clientSecret.trim()
      ? ""
      : "Paste the client secret from the Dev Dashboard.",
  name:
    form.name.trim().length < 2 ? "Enter a name your team will recognize." : "",
});

const saveApp = (
  form: AppForm,
  editing: ShopifyApp | null,
  organizationId: string
) => {
  const shared = {
    name: form.name.trim(),
    organizationId,
    scopes: parseScopes(form.scopes),
    tokenMode: form.tokenMode,
  };
  return editing
    ? apiClient.shopifyApps.update({
        ...shared,
        appId: editing.id,
        installLink: form.installLink.trim() || null,
        ...(form.clientSecret ? { clientSecret: form.clientSecret } : {}),
      })
    : apiClient.shopifyApps.create({
        ...shared,
        clientId: form.clientId.trim(),
        clientSecret: form.clientSecret,
        ...(form.installLink.trim()
          ? { installLink: form.installLink.trim() }
          : {}),
      });
};

function AppFormFields({
  editing,
  onClose,
  onSaved,
  organizationId,
}: {
  editing: ShopifyApp | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
  organizationId: string;
}) {
  const [form, setForm] = useState<AppForm>(
    editing ? toForm(editing) : EMPTY_FORM
  );
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = {
    clientId: useId(),
    clientSecret: useId(),
    installLink: useId(),
    name: useId(),
    scopes: useId(),
  };
  const setField = <TKey extends keyof AppForm>(
    key: TKey,
    value: AppForm[TKey]
  ) => setForm((current) => ({ ...current, [key]: value }));
  const errors = formErrors(form, Boolean(editing));
  const shown = tried ? errors : { clientId: "", clientSecret: "", name: "" };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (busy || errors.clientId || errors.clientSecret || errors.name) {
      return;
    }
    setFailure(null);
    setBusy(true);
    try {
      await saveApp(form, editing, organizationId);
      await onSaved();
      toast.success(
        editing ? `${form.name.trim()} saved` : `${form.name.trim()} registered`
      );
      onClose();
    } catch (cause) {
      setFailure(getApiErrorMessage(cause, "Not saved. Try again."));
      setBusy(false);
    }
  };

  let submitLabel: ReactNode = editing ? "Save changes" : "Register app";
  if (failure) {
    submitLabel = "Try again";
  }
  if (busy) {
    submitLabel = (
      <span className="wz-swap gap-1.5">
        <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />
        Saving…
      </span>
    );
  }

  return (
    <form className="flex min-h-0 flex-1 flex-col" noValidate onSubmit={submit}>
      <SheetHeader className="gap-1 px-[18px] pt-[18px] pb-3.5">
        <SheetTitle>
          {editing ? `Edit ${editing.name}` : "Register a Shopify app"}
        </SheetTitle>
        <SheetDescription>
          Wizdek uses these to connect stores through the app. Shopify checks
          them when a store connects.
        </SheetDescription>
      </SheetHeader>
      <SheetBody className="gap-[18px] p-[18px]">
        <div className="bg-wz-panel border-wz-line-2 text-wz-fg-3 flex gap-2.5 rounded-[10px] border p-3 text-[13px]">
          <Info
            aria-hidden="true"
            className="text-wz-fg-4 mt-px size-4 flex-none"
          />
          <span>
            Copy these from the app's settings in the Shopify Dev Dashboard.{" "}
            <a
              className="text-wz-accent-2 hover:text-wz-accent-3 font-medium"
              href={DEV_DASHBOARD_URL}
              rel="noreferrer"
              target="_blank"
            >
              Open Dev Dashboard
            </a>
          </span>
        </div>
        <ShopifyAppUrls />
        <Field error={shown.name} htmlFor={ids.name} label="App name">
          <Input
            aria-invalid={Boolean(shown.name)}
            className="h-9"
            id={ids.name}
            maxLength={80}
            onChange={(event) => setField("name", event.target.value)}
            placeholder="Wizloft Ops"
            value={form.name}
          />
        </Field>
        <Field
          error={shown.clientId}
          hint={
            editing
              ? "The client ID can't change. Register the app again to use another."
              : undefined
          }
          htmlFor={ids.clientId}
          label="Client ID"
        >
          <Input
            aria-invalid={Boolean(shown.clientId)}
            className="h-9 font-mono text-[12.5px]"
            disabled={Boolean(editing)}
            id={ids.clientId}
            onChange={(event) => setField("clientId", event.target.value)}
            placeholder="3f9a8b…"
            spellCheck={false}
            value={form.clientId}
          />
        </Field>
        <Field
          error={shown.clientSecret}
          hint="Stored encrypted. Wizdek never shows it again."
          htmlFor={ids.clientSecret}
          label="Client secret"
        >
          <Input
            aria-invalid={Boolean(shown.clientSecret)}
            autoComplete="off"
            className="h-9 font-mono text-[12.5px]"
            id={ids.clientSecret}
            onChange={(event) => setField("clientSecret", event.target.value)}
            placeholder={
              editing ? "Leave blank to keep the current secret" : "shpss_…"
            }
            type="password"
            value={form.clientSecret}
          />
        </Field>
        <Field
          hint="Comma-separated. Must match the scopes configured in the Dev Dashboard."
          htmlFor={ids.scopes}
          label="Scopes"
        >
          <Input
            className="h-9 font-mono text-[12.5px]"
            id={ids.scopes}
            onChange={(event) => setField("scopes", event.target.value)}
            placeholder="read_orders, write_orders"
            spellCheck={false}
            value={form.scopes}
          />
        </Field>
        <Field
          hint="The app's install link from the Dev Dashboard, for store owners."
          htmlFor={ids.installLink}
          label={
            <>
              Install link{" "}
              <span className="text-wz-fg-4 font-normal">Optional</span>
            </>
          }
        >
          <Input
            className="h-9 font-mono text-[12.5px]"
            id={ids.installLink}
            onChange={(event) => setField("installLink", event.target.value)}
            placeholder="https://admin.shopify.com/…"
            type="url"
            value={form.installLink}
          />
        </Field>
        <TokenModePicker
          onChange={(mode) => setField("tokenMode", mode)}
          value={form.tokenMode}
        />
        {failure ? (
          <div
            className="wz-up flex gap-2.5 rounded-[10px] border p-3 text-[13px]"
            role="alert"
            style={{
              background: "color-mix(in srgb, var(--wz-red) 8%, transparent)",
              borderColor: "color-mix(in srgb, var(--wz-red) 25%, transparent)",
            }}
          >
            <CircleAlert
              aria-hidden="true"
              className="text-wz-red-2 mt-px size-4 flex-none"
            />
            <span className="text-wz-red-5 wrap-anywhere">{failure}</span>
          </div>
        ) : null}
      </SheetBody>
      <SheetFooter className="border-wz-line-2 px-[18px] py-3.5">
        <Button disabled={busy} onClick={onClose} type="button" variant="ghost">
          Cancel
        </Button>
        <Button
          aria-busy={busy}
          className="min-w-[132px] px-3.5"
          disabled={busy}
          type="submit"
        >
          {submitLabel}
        </Button>
      </SheetFooter>
    </form>
  );
}

const AppDrawer = ({
  editing,
  onClose,
  onSaved,
  open,
  organizationId,
}: {
  editing: ShopifyApp | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
  open: boolean;
  organizationId: string | null;
}) => (
  <Sheet onOpenChange={(next) => (next ? null : onClose())} open={open}>
    <SheetContent
      className="gap-0 p-0 data-[side=right]:w-[min(480px,calc(100%-16px))]"
      showCloseButton
      side="right"
    >
      {open && organizationId ? (
        <AppFormFields
          editing={editing}
          key={editing?.id ?? "new"}
          onClose={onClose}
          onSaved={onSaved}
          organizationId={organizationId}
        />
      ) : null}
    </SheetContent>
  </Sheet>
);

function AppRow({
  app,
  canManage,
  onDeleted,
  onEdit,
  organizationId,
  phone,
}: {
  app: ShopifyApp;
  canManage: boolean;
  onDeleted: () => Promise<unknown>;
  onEdit: () => void;
  organizationId: string;
  /** Phones show the app as a card. */
  phone: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const inUse = app.storeCount > 0;
  const chip = MODE_CHIPS[app.tokenMode];
  const remove = async () => {
    setBusy(true);
    try {
      await apiClient.shopifyApps.delete({ appId: app.id, organizationId });
      toast.success(`${app.name} deleted`, {
        description: "No stores were using it.",
      });
      await onDeleted();
    } catch (cause) {
      toast.error(`Couldn't delete ${app.name}`, {
        description: getApiErrorMessage(cause, "Try again."),
      });
      setBusy(false);
      setConfirming(false);
    }
  };
  const tokenChip = (
    <span
      className={cn(
        "inline-flex h-5 flex-none items-center rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap",
        chip.style
      )}
    >
      {chip.label}
    </span>
  );
  const clientId = (
    <>
      <span className="text-wz-fg-2 truncate font-mono text-[12.5px]">
        {app.clientId}
      </span>
      <CopyAction
        className="size-[26px] flex-none rounded-[6px] max-xl:size-8 [&_svg]:size-3.5"
        iconOnly
        label={`Copy client ID of ${app.name}`}
        onCopy={() => navigator.clipboard.writeText(app.clientId)}
        variant="ghost"
      />
    </>
  );
  const storeCount = (
    <span
      className={cn(
        "text-[13px] tabular-nums",
        inUse ? "text-wz-fg" : "text-wz-fg-4"
      )}
    >
      {plural(app.storeCount, "store")}
    </span>
  );
  const actions = canManage ? (
    <AppActions
      app={app}
      busy={busy}
      confirming={confirming}
      onCancel={() => setConfirming(false)}
      onConfirm={remove}
      onDelete={() => setConfirming(true)}
      onEdit={onEdit}
    />
  ) : null;
  if (phone) {
    return (
      <ListCard>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate font-medium">{app.name}</span>
            {tokenChip}
          </span>
          <span className="flex min-w-0 items-center gap-1">{clientId}</span>
          <span className="text-wz-fg-4 flex flex-wrap items-center gap-x-1.5 text-[12.5px]">
            {storeCount}
            <span aria-hidden="true">·</span>
            <span className="truncate font-mono text-[12px]">
              {app.scopes.length > 0 ? scopeSummary(app.scopes) : "No scopes"}
            </span>
          </span>
        </div>
        {actions ? (
          <div className="flex gap-2 [&>*]:flex-1">{actions}</div>
        ) : null}
      </ListCard>
    );
  }
  return (
    <tr className={cn(GRID, "border-wz-raised min-h-[60px] border-t")}>
      <td className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate font-medium">{app.name}</span>
        <span className="text-wz-fg-4 inline-flex items-center gap-[5px] text-[12px]">
          <Lock aria-hidden="true" className="size-3" />
          Client secret encrypted
        </span>
      </td>
      <td className="flex min-w-0 items-center gap-1">{clientId}</td>
      <td>{tokenChip}</td>
      <td
        className="text-wz-fg-3 truncate font-mono text-[12px] whitespace-pre max-xl:hidden"
        title={app.scopes.join(", ")}
      >
        {app.scopes.length > 0 ? scopeSummary(app.scopes) : "—"}
      </td>
      <td>{storeCount}</td>
      <td className="flex justify-end gap-1.5">{actions}</td>
    </tr>
  );
}

/** Edit and delete, or the delete confirmation in their place. */
const AppActions = ({
  app,
  busy,
  confirming,
  onCancel,
  onConfirm,
  onDelete,
  onEdit,
}: {
  app: ShopifyApp;
  busy: boolean;
  confirming: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onDelete: () => void;
  onEdit: () => void;
}) => {
  const inUse = app.storeCount > 0;
  if (confirming) {
    return (
      <>
        <Button disabled={busy} onClick={onCancel} size="sm" variant="ghost">
          Cancel
        </Button>
        <Button
          aria-busy={busy}
          disabled={busy}
          onClick={onConfirm}
          size="sm"
          variant="danger"
        >
          {busy ? "Deleting…" : "Delete app"}
        </Button>
      </>
    );
  }
  return (
    <>
      <Button
        aria-label={`Edit ${app.name}`}
        onClick={onEdit}
        size="sm"
        variant="secondary"
      >
        Edit
      </Button>
      <Button
        aria-label={`Delete ${app.name}`}
        className={inUse ? "text-wz-fg-5" : "text-wz-red-3"}
        disabled={inUse}
        onClick={onDelete}
        size="sm"
        title={
          inUse
            ? `Used by ${plural(app.storeCount, "store")}. Remove ${app.storeCount === 1 ? "it" : "them"} to delete the app.`
            : undefined
        }
        variant="ghost"
      >
        Delete
      </Button>
    </>
  );
};

const AppsTable = ({
  apps,
  canManage,
  onDeleted,
  onEdit,
  organizationId,
}: {
  apps: readonly ShopifyApp[];
  canManage: boolean;
  onDeleted: () => Promise<unknown>;
  onEdit: (app: ShopifyApp) => void;
  organizationId: string;
}) => {
  const phone = usePhone();
  const rows = apps.map((app) => (
    <AppRow
      app={app}
      canManage={canManage}
      key={app.id}
      onDeleted={onDeleted}
      onEdit={() => onEdit(app)}
      organizationId={organizationId}
      phone={phone}
    />
  ));
  return (
    <>
      {phone ? (
        <CardList aria-label="Registered apps">{rows}</CardList>
      ) : (
        <section
          aria-label="Registered apps"
          className="bg-wz-surface border-wz-line-2 relative overflow-x-auto rounded-[12px] border"
        >
          <table className="block border-collapse text-left text-[14px] xl:min-w-[860px]">
            <thead className="block">
              <tr
                className={cn(
                  GRID,
                  "text-wz-fg-4 py-2.5 text-[12px] [&_th]:font-normal"
                )}
              >
                <th scope="col">App</th>
                <th scope="col">Client ID</th>
                <th scope="col">Token mode</th>
                <th className="max-xl:hidden" scope="col">
                  Scopes
                </th>
                <th scope="col">Stores</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="block">{rows}</tbody>
          </table>
        </section>
      )}
      <p className="text-wz-fg-4 m-0 text-[13px]">
        Stores connected with a pasted Admin API token don't need an app. An app
        can be deleted once no store is connected through it.
      </p>
    </>
  );
};

const NoApps = ({
  canManage,
  onRegister,
}: {
  canManage: boolean;
  onRegister: () => void;
}) => (
  <section className="bg-wz-surface border-wz-line-2 flex flex-col items-center gap-2.5 rounded-[12px] border px-6 py-12 text-center">
    <span className="bg-wz-raised border-wz-border text-wz-fg-2 grid size-10 place-items-center rounded-[10px] border">
      <KeyRound aria-hidden="true" className="size-[18px]" />
    </span>
    <h2 className="mt-1 mb-0 text-[16px] font-semibold">
      No app registered yet
    </h2>
    <p className="text-wz-fg-3 m-0 max-w-[420px]">
      Register an app from the Shopify Dev Dashboard to connect stores with app
      credentials or OAuth. Stores with a pasted token don't need one.
    </p>
    {canManage ? (
      <Button className="mt-1.5" onClick={onRegister}>
        <Plus aria-hidden="true" />
        Register your first app
      </Button>
    ) : (
      <p className="text-wz-fg-4 m-0 text-[12.5px]">
        Ask a store manager to register an app.
      </p>
    )}
  </section>
);

export function ShopifyAppsPanel() {
  const queryClient = useQueryClient();
  const { organization } = useActiveOrganization();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const organizationId = organization?.id ?? null;
  const apps = useShopifyApps(organizationId);
  const [drawer, setDrawer] = useState<{ app: ShopifyApp | null } | null>(null);
  const canManage = can("stores:manage");
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: ["shopify-apps", organizationId],
    });
  const list = apps.data ?? [];
  const isLoading = apps.isLoading || permissionsLoading;
  const register = () => setDrawer({ app: null });

  return (
    <>
      <PageFrame>
        <PageTitle
          actions={
            canManage ? (
              <Button onClick={register}>
                <Plus aria-hidden="true" />
                Register app
              </Button>
            ) : null
          }
          description="Apps from the Shopify Dev Dashboard that Wizdek connects stores through. Used by the App credentials and OAuth methods."
          title="Shopify apps"
        />
        <StoresTabs appCount={apps.data?.length} current="apps" />
        {permissionsLoading || canManage ? null : (
          <ReadOnlyBanner>
            You can view registered apps. Ask an Owner for the{" "}
            <strong>Manage Shopify stores</strong> permission.
          </ReadOnlyBanner>
        )}
        {apps.isError ? (
          <ErrorAlert
            message="Connected stores are unaffected."
            onRetry={() => {
              apps.refetch({ throwOnError: true }).catch(() => {
                toast.error("Couldn't load Shopify apps.");
              });
            }}
            title="Couldn't load Shopify apps."
          />
        ) : null}
        {isLoading ? (
          <div className="flex flex-col gap-2" role="status">
            <span className="sr-only">Loading Shopify apps</span>
            <Shimmer className="h-[60px] rounded-[12px]" />
            <Shimmer className="h-[60px] rounded-[12px]" />
          </div>
        ) : null}
        {!(isLoading || apps.isError) && list.length === 0 ? (
          <NoApps canManage={canManage} onRegister={register} />
        ) : null}
        {list.length > 0 && organizationId ? (
          <AppsTable
            apps={list}
            canManage={canManage}
            onDeleted={refresh}
            onEdit={(app) => setDrawer({ app })}
            organizationId={organizationId}
          />
        ) : null}
      </PageFrame>
      <AppDrawer
        editing={drawer?.app ?? null}
        onClose={() => setDrawer(null)}
        onSaved={refresh}
        open={canManage && drawer !== null}
        organizationId={organizationId}
      />
    </>
  );
}
