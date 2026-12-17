"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  Check,
  CircleAlert,
  CopyAction,
  choiceCard,
  cn,
  type Environment,
  ExternalLink,
  Input,
  LoaderCircle,
  Plus,
  SegmentedControl,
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
import { Textarea } from "@repo/design-system/components/ui/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useId, useRef, useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { OptionSelect } from "../lib/option-select";
import { useShopifyApps, useStores } from "../lib/queries";
import {
  domainProblem,
  NEW_APP,
  newAppProblem,
  parseScopes,
  shopDomains,
  suggestedApp,
  suggestedEnvironment,
  suggestedMethod,
} from "./connect-model";
import {
  type ConnectMethod,
  type ConnectPreset,
  ENVIRONMENT_DOTS,
  ENVIRONMENT_OPTIONS,
  type ShopifyApp,
} from "./store-labels";

/** The API accepts ten domains per request; longer lists go in chunks. */
const DOMAINS_PER_REQUEST = 10;
const SHOPIFY_SUFFIX_PATTERN = /\.myshopify\.com$/i;
const DONE_HOLD_MS = 650;

const Label = ({
  children,
  htmlFor,
}: {
  children: ReactNode;
  htmlFor?: string;
}) => (
  <label className="text-[13px] font-medium" htmlFor={htmlFor}>
    {children}
  </label>
);

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-wz-fg-4 m-0 text-[12px]">{children}</p>
);

const FieldError = ({ children }: { children: ReactNode }) =>
  children ? (
    <p className="text-wz-red-2 m-0 text-[12px]" role="alert">
      {children}
    </p>
  ) : null;

const EnvironmentPicker = ({
  onChange,
  value,
}: {
  onChange: (environment: Environment) => void;
  value: Environment;
}) => (
  <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
    <legend className="mb-1.5 p-0 text-[13px] font-medium">Environment</legend>
    <div className="grid grid-cols-3 gap-2">
      {ENVIRONMENT_OPTIONS.map((option) => (
        <button
          aria-pressed={option.value === value}
          className={cn(
            choiceCard(option.value === value),
            "text-wz-fg flex h-[38px] items-center gap-2 rounded-[8px] px-3"
          )}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          <span
            aria-hidden="true"
            className="size-2 rounded-full"
            style={{ background: ENVIRONMENT_DOTS[option.value] }}
          />
          {option.label}
        </button>
      ))}
    </div>
    <Hint>
      {value === "PROD"
        ? "Writes to production ask for confirmation and name the store."
        : "For development and QA stores."}
    </Hint>
  </fieldset>
);

const RedirectUrl = () => {
  const url = new URL(
    "/api/shopify/oauth/callback",
    process.env.NEXT_PUBLIC_APP_URL
  ).toString();
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">Redirect URL</span>
      <div className="flex gap-1.5">
        <code className="border-wz-active bg-wz-subtle text-wz-fg-3 flex min-h-9 min-w-0 flex-1 items-center rounded-[8px] border px-2.5 py-1 font-mono text-[12px] break-all">
          {url}
        </code>
        <CopyAction
          className="size-9"
          iconOnly
          label="Copy redirect URL"
          onCopy={() => navigator.clipboard.writeText(url)}
          variant="secondary"
        />
      </div>
      <Hint>
        Add this URL to the app’s allowed redirects. Approve in the same browser
        while signed into Wizdek.
      </Hint>
    </div>
  );
};

interface Failure {
  description: string;
  title: string;
}

type Phase = "busy" | "done" | "idle";

/**
 * Connects stores by token, app credentials or OAuth, as on the Stores board.
 * Calls `onConnected` with the ids of the stores it added or reconnected.
 */
export function ConnectStoreDrawer({
  onClose,
  onConnected,
  open,
  preset,
}: {
  onClose: () => void;
  onConnected: (storeIds: string[]) => Promise<void> | void;
  open: boolean;
  preset: ConnectPreset;
}) {
  return (
    <Sheet onOpenChange={(next) => (next ? null : onClose())} open={open}>
      <SheetContent className="gap-0 p-0" showCloseButton side="right">
        {open ? (
          <ConnectForm
            onClose={onClose}
            onConnected={onConnected}
            preset={preset}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

interface FormProps {
  onClose: () => void;
  onConnected: (storeIds: string[]) => Promise<void> | void;
  preset: ConnectPreset;
}

function useConnect({ onClose, onConnected, preset }: FormProps) {
  const { organization, refresh } = useActiveOrganization();
  const organizationId = organization?.id ?? null;
  const queryClient = useQueryClient();
  const appQuery = useShopifyApps(organizationId);
  const apps = appQuery.data ?? [];
  const stores = useStores(organizationId).data ?? [];
  const [choice, setChoice] = useState<ConnectMethod | undefined>(
    preset.method
  );
  const [appId, setAppId] = useState(preset.appId);
  const [chosenEnvironment, setEnvironment] = useState(preset.environment);
  const [domain, setDomain] = useState(
    (preset.shop ?? "").replace(SHOPIFY_SUFFIX_PATTERN, "")
  );
  const [multiple, setMultiple] = useState(false);
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [appName, setAppName] = useState("");
  const [scopes, setScopes] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [tried, setTried] = useState(false);
  const locked = useRef(false);
  const id = useId();
  const list = shopDomains(domain);
  const [first] = list;
  const environment = chosenEnvironment ?? suggestedEnvironment(stores, list);
  const selected = appId ?? suggestedApp(apps, stores, first);
  const adding = selected === NEW_APP;
  const app = apps.find((entry) => entry.id === selected);
  const method = choice ?? suggestedMethod(stores, selected, first);
  const oauth = method === "oauth";
  const useToken = method === "token";
  const bulk = (multiple && method === "creds") || list.length > 1;
  const duplicate =
    adding && apps.find((entry) => entry.clientId === clientId.trim());
  const requested = oauth ? parseScopes(scopes) : [];
  const domainError = domainProblem(list, method !== "creds");
  const appError = adding ? newAppProblem(clientId, secret, requested) : "";
  const busy = phase !== "idle";

  const selectApp = (value: string) => {
    setAppId(value);
    setChoice(undefined);
    setFailure(null);
    setTried(false);
    setSecret("");
  };

  const pick = (value: ConnectMethod | undefined) => {
    setChoice(value);
    setFailure(null);
    setTried(false);
    setToken("");
    if (value === "token") {
      setSecret("");
    }
  };

  const refreshStores = async (ids: string[]) => {
    await Promise.all([
      refresh(),
      onConnected(ids),
      queryClient.invalidateQueries({
        queryKey: ["shopify-apps", organizationId],
      }),
    ]);
  };

  const finish = async (ids: string[]) => {
    setPhase("done");
    await refreshStores(ids);
    setTimeout(onClose, DONE_HOLD_MS);
  };

  const register = async (workspace: string) => {
    const { data } = await apiClient.shopifyApps.create({
      clientId: clientId.trim(),
      clientSecret: secret.trim(),
      name:
        appName.trim() ||
        (first ?? "Shopify").replace(SHOPIFY_SUFFIX_PATTERN, "").slice(0, 75) +
          " app",
      organizationId: workspace,
      scopes: requested,
      tokenMode: "EXPIRING",
    });
    setSecret("");
    setClientId("");
    setAppName("");
    setScopes("");
    setAppId(data.id);
    setChoice(method);
    queryClient.setQueryData<ShopifyApp[]>(
      ["shopify-apps", workspace],
      (current = []) => [
        ...current.filter((entry) => entry.id !== data.id),
        data,
      ]
    );
    return data.id;
  };

  const connectCredentials = async (workspace: string, chosen: string) => {
    const connected: string[] = [];
    const failed: string[] = [];
    const errors: string[] = [];
    for (let start = 0; start < list.length; start += DOMAINS_PER_REQUEST) {
      try {
        const { data } = await apiClient.shopifyStores.connectClientCredentials(
          {
            appId: chosen,
            environment,
            organizationId: workspace,
            shopDomains: list.slice(start, start + DOMAINS_PER_REQUEST),
            ...(list.length === 1 && name.trim() ? { name: name.trim() } : {}),
          }
        );
        for (const result of data) {
          if (result.ok && result.store) {
            connected.push(result.store.id);
          } else {
            failed.push(result.shopDomain);
            errors.push(`${result.shopDomain} — ${result.error}`);
          }
        }
      } catch (cause) {
        failed.push(...list.slice(start));
        errors.push(
          getApiErrorMessage(cause, "Check the connection before retrying.")
        );
        break;
      }
    }
    if (!failed.length) {
      await finish(connected);
      return;
    }
    if (connected.length) {
      await refreshStores(connected);
    }
    setDomain(failed.join("\n"));
    setEnvironment(environment);
    setChoice("creds");
    setFailure({
      description: errors.join("\n"),
      title: connected.length
        ? `Connected ${connected.length} of ${list.length}. Retry the remaining stores.`
        : "Couldn’t connect to Shopify",
    });
    setPhase("idle");
  };

  const invalidCredentials = useToken
    ? !token.trim()
    : Boolean(duplicate || appError || !(adding || app));
  const submit = async () => {
    if (!organizationId || busy || locked.current) {
      return;
    }
    setTried(true);
    setFailure(null);
    if (domainError || !first || invalidCredentials) {
      return;
    }
    setPhase("busy");
    locked.current = true;
    const target = {
      organizationId,
      environment,
      shopDomain: first,
      ...(name.trim() ? { name: name.trim() } : {}),
    };
    try {
      if (useToken) {
        const { data } = await apiClient.shopifyStores.connectStaticToken({
          ...target,
          accessToken: token.trim(),
        });
        await finish([data.id]);
        return;
      }
      const chosen = adding ? await register(organizationId) : selected;
      if (oauth) {
        const { data } = await apiClient.shopifyStores.beginOAuth({
          ...target,
          appId: chosen,
        });
        window.location.assign(data.authorizeUrl);
      } else {
        await connectCredentials(organizationId, chosen);
      }
    } catch (cause) {
      setPhase("idle");
      setFailure({
        title: "Couldn’t connect store",
        description: getApiErrorMessage(cause, "Try again."),
      });
    } finally {
      locked.current = false;
    }
  };

  const changeDomain = (value: string) => {
    setDomain(value);
    setFailure(null);
  };
  const updateMethod = (value: "creds" | "oauth") => pick(value);
  return {
    id,
    organization,
    phase,
    busy,
    submit,
    failure,
    list,
    first,
    domain,
    domainError,
    tried,
    bulk,
    multiple,
    setMultiple,
    changeDomain,
    method,
    useToken,
    token,
    setToken,
    pick,
    appQuery,
    apps,
    adding,
    app,
    selected,
    selectApp,
    clientId,
    setClientId,
    duplicate,
    secret,
    setSecret,
    appError,
    oauth,
    updateMethod,
    scopes,
    setScopes,
    environment,
    setEnvironment,
    name,
    setName,
    appName,
    setAppName,
  };
}

type ConnectFields = ReturnType<typeof useConnect>;

function DomainInput({
  id,
  bulk,
  multiple,
  method,
  list,
  setMultiple,
  domain,
  domainError,
  first,
  tried,
  changeDomain,
}: Pick<
  ConnectFields,
  | "id"
  | "bulk"
  | "multiple"
  | "method"
  | "list"
  | "setMultiple"
  | "domain"
  | "domainError"
  | "first"
  | "tried"
  | "changeDomain"
>) {
  const singleHint =
    first && !domainError && first !== domain.trim()
      ? first
      : "A shop name, myshopify.com domain or Shopify admin URL.";
  const hint = bulk
    ? "One shop per line. Each store is checked separately."
    : singleHint;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={`${id}domain`}>
          {bulk ? "Shop domains" : "Shop domain"}
        </Label>
        {method === "creds" && list.length <= 1 ? (
          <button
            className="text-wz-accent-2 flex items-center gap-1 text-[12px] hover:underline"
            onClick={() => setMultiple(!multiple)}
            type="button"
          >
            {multiple ? (
              "One store"
            ) : (
              <>
                <Plus className="size-3.5" />
                Add multiple
              </>
            )}
          </button>
        ) : null}
      </div>
      {bulk ? (
        <Textarea
          aria-invalid={tried && Boolean(domainError)}
          id={`${id}domain`}
          onChange={(event) => changeDomain(event.target.value)}
          placeholder={"shop-one.myshopify.com\nshop-two.myshopify.com"}
          rows={3}
          spellCheck={false}
          value={domain}
        />
      ) : (
        <Input
          aria-invalid={tried && Boolean(domainError)}
          autoComplete="off"
          id={`${id}domain`}
          onChange={(event) => changeDomain(event.target.value)}
          onPaste={(event) => {
            const text = event.clipboardData.getData("text");
            if (shopDomains(text).length > 1) {
              event.preventDefault();
              changeDomain(text);
              setMultiple(true);
            }
          }}
          placeholder="your-store.myshopify.com"
          spellCheck={false}
          value={domain}
        />
      )}
      <FieldError>{tried ? domainError : null}</FieldError>
      <Hint>{hint}</Hint>
    </div>
  );
}

function TokenInput({
  id,
  token,
  tried,
  setToken,
  pick,
}: Pick<ConnectFields, "id" | "token" | "tried" | "setToken" | "pick">) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}token`}>Admin API access token</Label>
      <Input
        aria-invalid={tried && !token.trim()}
        autoComplete="off"
        id={`${id}token`}
        onChange={(event) => setToken(event.target.value)}
        placeholder="shpat_…"
        type="password"
        value={token}
      />
      <FieldError>
        {tried && !token.trim() && "Paste an Admin API access token."}
      </FieldError>
      <Hint>
        Use a token from an existing custom app. Pasted tokens can’t renew
        automatically.
      </Hint>
      <button
        className="text-wz-accent-2 self-start text-[13px] hover:underline"
        onClick={() => pick(undefined)}
        type="button"
      >
        Use a Shopify app instead
      </button>
    </div>
  );
}

function AppInput({
  id,
  appQuery,
  apps,
  app,
  selected,
  selectApp,
  busy,
  adding,
  clientId,
  setClientId,
  secret,
  setSecret,
  appError,
  duplicate,
  tried,
}: Pick<
  ConnectFields,
  | "id"
  | "appQuery"
  | "apps"
  | "app"
  | "selected"
  | "selectApp"
  | "busy"
  | "adding"
  | "clientId"
  | "setClientId"
  | "secret"
  | "setSecret"
  | "appError"
  | "duplicate"
  | "tried"
>) {
  if (appQuery.isLoading) {
    return <Hint>Loading Shopify apps…</Hint>;
  }
  if (appQuery.isError) {
    return (
      <div role="alert">
        Couldn’t load Shopify apps.{" "}
        <button
          className="text-wz-accent-2"
          onClick={() => appQuery.refetch()}
          type="button"
        >
          Retry
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-medium">Shopify app</span>
        {adding ? (
          <a
            className="text-wz-accent-2 inline-flex items-center gap-1 text-[12px] hover:underline"
            href="https://dev.shopify.com/dashboard"
            rel="noopener noreferrer"
            target="_blank"
          >
            Dev Dashboard <ExternalLink className="size-3" />
          </a>
        ) : null}
      </div>
      {apps.length ? (
        <OptionSelect
          aria-invalid={tried && !(app || adding)}
          aria-label="Shopify app"
          disabled={busy}
          id={`${id}app`}
          onValueChange={selectApp}
          options={[
            ...apps.map((entry) => ({
              label: entry.name,
              value: entry.id,
            })),
            { label: "+ Add another app", value: NEW_APP },
          ]}
          placeholder="Choose an app"
          value={selected || null}
        />
      ) : null}
      {adding ? (
        <div className="bg-wz-inset border-wz-border flex flex-col gap-3 rounded-[10px] border p-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}client`}>Client ID</Label>
            <Input
              autoComplete="off"
              id={`${id}client`}
              maxLength={128}
              onChange={(event) => setClientId(event.target.value)}
              placeholder="From your app’s Settings"
              spellCheck={false}
              value={clientId}
            />
          </div>
          {duplicate ? (
            <button
              className="text-wz-accent-2 text-left text-[13px] hover:underline"
              onClick={() => selectApp(duplicate.id)}
              type="button"
            >
              Already saved. Use {duplicate.name}
            </button>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}secret`}>Client secret</Label>
              <Input
                autoComplete="new-password"
                id={`${id}secret`}
                maxLength={512}
                onChange={(event) => setSecret(event.target.value)}
                placeholder="Paste client secret"
                type="password"
                value={secret}
              />
              <FieldError>{tried ? appError : null}</FieldError>
              <Hint>
                Wizdek saves this app before connecting. The secret is
                encrypted.
              </Hint>
            </div>
          )}
        </div>
      ) : (
        <FieldError>{tried && !app && "Select a Shopify app."}</FieldError>
      )}
    </div>
  );
}

function OrganizationChoice({
  id,
  oauth,
  updateMethod,
  app,
  adding,
  scopes,
  setScopes,
}: Pick<
  ConnectFields,
  "id" | "oauth" | "updateMethod" | "app" | "adding" | "scopes" | "setScopes"
>) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium">
        App and store ownership in Shopify
      </span>
      <SegmentedControl
        aria-label="Shopify organization"
        className="w-full"
        onValueChange={updateMethod}
        options={[
          { value: "creds", label: "Same organization" },
          { value: "oauth", label: "Different organizations" },
        ]}
        value={oauth ? "oauth" : "creds"}
      />
      {oauth ? (
        <>
          <Hint>Connect one store at a time with Shopify approval.</Hint>
          {adding ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${id}scopes`}>Access scopes</Label>
              <Input
                id={`${id}scopes`}
                onChange={(event) => setScopes(event.target.value)}
                placeholder="read_orders, read_products"
                value={scopes}
              />
              <Hint>
                Match the app’s scopes. Leave blank for Shopify-managed scopes.
              </Hint>
            </div>
          ) : null}
          {!adding && app?.scopes.length ? (
            <Hint>Requested permissions · {app.scopes.join(", ")}</Hint>
          ) : null}
          <RedirectUrl />
        </>
      ) : (
        <Hint>
          Install the app on this store first. Wizdek renews access
          automatically.
        </Hint>
      )}
    </div>
  );
}

function AdvancedFields({
  id,
  list,
  name,
  setName,
  adding,
  useToken,
  appName,
  setAppName,
  pick,
}: Pick<
  ConnectFields,
  | "id"
  | "list"
  | "name"
  | "setName"
  | "adding"
  | "useToken"
  | "appName"
  | "setAppName"
  | "pick"
>) {
  return (
    <details className="border-wz-line-2 border-t pt-3 text-[13px]">
      <summary className="text-wz-fg-3 cursor-pointer font-medium">
        Advanced
      </summary>
      <div className="mt-3 flex flex-col gap-3">
        {list.length <= 1 ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}name`}>Display name</Label>
            <Input
              id={`${id}name`}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              placeholder="Use the Shopify store name"
              value={name}
            />
          </div>
        ) : null}
        {adding && !useToken ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}app-name`}>App name in Wizdek</Label>
            <Input
              id={`${id}app-name`}
              maxLength={80}
              minLength={2}
              onChange={(event) => setAppName(event.target.value)}
              placeholder="Use the shop name"
              value={appName}
            />
          </div>
        ) : null}
        {useToken ? null : (
          <button
            className="text-wz-accent-2 self-start hover:underline"
            onClick={() => pick("token")}
            type="button"
          >
            Use an existing Admin API token
          </button>
        )}
      </div>
    </details>
  );
}

function SubmitLabel({
  phase,
  oauth,
  list,
}: Pick<ConnectFields, "phase" | "oauth" | "list">) {
  if (phase === "busy") {
    return (
      <>
        <LoaderCircle className="size-4 animate-spin" />
        {oauth ? "Opening Shopify…" : "Verifying…"}
      </>
    );
  }
  if (phase === "done") {
    return (
      <>
        <Check className="size-4" />
        Connected
      </>
    );
  }
  if (oauth) {
    return (
      <>
        Continue to Shopify <ExternalLink className="size-4" />
      </>
    );
  }
  return list.length > 1 ? `Connect ${list.length} stores` : "Connect store";
}
function ConnectForm(props: FormProps) {
  const fields = useConnect(props);
  const {
    organization,
    id,
    submit,
    busy,
    useToken,
    environment,
    setEnvironment,
    failure,
    app,
    appQuery,
    duplicate,
  } = fields;
  const { onClose } = props;
  return (
    <>
      <SheetHeader className="gap-1 px-5 pt-[18px] pb-4">
        <SheetTitle>Connect store</SheetTitle>
        <SheetDescription>Connect to {organization?.name}.</SheetDescription>
      </SheetHeader>
      <SheetBody className="gap-4 px-5 pt-[18px] pb-6">
        <form
          id={id}
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <fieldset
            className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0"
            disabled={busy}
          >
            <DomainInput {...fields} />
            {useToken ? (
              <TokenInput {...fields} />
            ) : (
              <>
                <AppInput {...fields} />
                <OrganizationChoice {...fields} />
              </>
            )}
            <EnvironmentPicker onChange={setEnvironment} value={environment} />
            <AdvancedFields {...fields} />
          </fieldset>
        </form>
      </SheetBody>
      {failure ? (
        <div
          className="bg-wz-subtle text-wz-red-2 flex max-h-32 gap-2 overflow-auto px-5 py-3 text-[13px]"
          role="alert"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <div className="min-w-0">
            <strong>{failure.title}</strong>
            <p className="m-0 mt-1 wrap-anywhere whitespace-pre-line">
              {failure.description}
            </p>
            {app && !useToken ? (
              <a
                className="text-wz-fg-2 underline"
                href="/stores/apps"
                rel="noopener noreferrer"
                target="_blank"
              >
                Manage Shopify apps
              </a>
            ) : null}
          </div>
        </div>
      ) : null}
      <SheetFooter className="bg-wz-subtle border-wz-active p-4">
        <Button
          className="h-9 px-3.5"
          disabled={busy}
          onClick={onClose}
          variant="secondary"
        >
          Cancel
        </Button>
        <Button
          aria-busy={busy}
          className="h-9 min-w-0 px-3.5"
          disabled={
            busy ||
            (!useToken &&
              (appQuery.isLoading || appQuery.isError || Boolean(duplicate)))
          }
          form={id}
          type="submit"
        >
          <SubmitLabel {...fields} />
        </Button>
      </SheetFooter>
    </>
  );
}
