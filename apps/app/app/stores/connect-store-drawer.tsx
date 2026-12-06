"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Box,
  Button,
  Check,
  CircleAlert,
  CopyAction,
  cn,
  type Environment,
  ExternalLink,
  Input,
  KeyRound,
  LoaderCircle,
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
import Link from "next/link";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useActiveOrganization } from "../lib/active-organization";
import { useShopifyApps } from "../lib/queries";
import {
  type ConnectMethod,
  type ConnectPreset,
  ENVIRONMENT_DOTS,
  ENVIRONMENT_OPTIONS,
  type ShopifyApp,
} from "./store-labels";

/** The API accepts ten domains per request; longer lists go in chunks. */
const DOMAINS_PER_REQUEST = 10;
const DOMAIN_SEPARATOR = /[\s,]+/;
const SHOPIFY_SUFFIX = ".myshopify.com";
const SHOPIFY_SUFFIX_PATTERN = /\.myshopify\.com$/i;
/** How long "Connected" stays on the button before the drawer closes. */
const DONE_HOLD_MS = 650;

/** "your-store" or "your-store.myshopify.com" both mean the same store. */
const toShopDomain = (value: string) => {
  const domain = value.trim().toLowerCase();
  return !domain || domain.includes(".")
    ? domain
    : `${domain}${SHOPIFY_SUFFIX}`;
};

const METHODS: {
  description: string;
  icon: ReactNode;
  tip?: string;
  title: string;
  value: ConnectMethod;
}[] = [
  {
    description:
      "Paste an shpat_ token from a custom app. Fastest for one store.",
    icon: <KeyRound />,
    tip: "Recommended",
    title: "Admin API token",
    value: "token",
  },
  {
    description:
      "Use one app's client ID and secret to connect several stores at once.",
    icon: <Box />,
    title: "App credentials",
    value: "creds",
  },
  {
    description: "Send the store owner through Shopify's install screen.",
    icon: <ExternalLink />,
    title: "OAuth install",
    value: "oauth",
  },
];

const SUBMIT_LABELS: Record<ConnectMethod, string> = {
  creds: "Connect stores",
  oauth: "Continue to Shopify",
  token: "Connect store",
};

const PICKED =
  "border-[color-mix(in_srgb,var(--wz-accent)_55%,transparent)] bg-[color-mix(in_srgb,var(--wz-accent)_7%,transparent)]";
const CARD =
  "border-wz-border hover:border-wz-border-3 hover:bg-wz-line-1 border transition-colors";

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

const MethodPicker = ({
  method,
  onChange,
}: {
  method: ConnectMethod;
  onChange: (method: ConnectMethod) => void;
}) => (
  <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
    <legend className="mb-2 p-0 text-[13px] font-medium">
      How do you want to connect?
    </legend>
    {METHODS.map((option) => {
      const on = option.value === method;
      return (
        <button
          aria-pressed={on}
          className={cn(
            CARD,
            "text-wz-fg flex w-full items-start gap-3 rounded-[10px] px-3.5 py-3 text-left",
            on && PICKED
          )}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          <span
            className={cn(
              "grid size-8 flex-none place-items-center rounded-[8px] [&_svg]:size-4 [&_svg]:stroke-[1.75]",
              on ? "text-wz-accent-3" : "bg-wz-line-2 text-wz-fg-3"
            )}
            style={
              on
                ? {
                    background:
                      "color-mix(in srgb, var(--wz-accent) 16%, transparent)",
                  }
                : undefined
            }
          >
            {option.icon}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center gap-2 font-medium">
              {option.title}
              {option.tip ? (
                <span
                  className="text-wz-green-3 rounded-full px-1.5 py-px text-[11px] font-medium"
                  style={{
                    background:
                      "color-mix(in srgb, var(--wz-green) 12%, transparent)",
                  }}
                >
                  {option.tip}
                </span>
              ) : null}
            </span>
            <span className="text-wz-fg-3 text-[13px]">
              {option.description}
            </span>
          </span>
          <span
            aria-hidden="true"
            className="mt-0.5 grid size-4 flex-none place-items-center rounded-full"
            style={{
              boxShadow: `inset 0 0 0 1.5px ${on ? "var(--wz-accent)" : "var(--wz-faint)"}`,
            }}
          >
            <span
              className="size-2 rounded-full"
              style={{ background: on ? "var(--wz-accent)" : "transparent" }}
            />
          </span>
        </button>
      );
    })}
  </fieldset>
);

const AppSelect = ({
  appId,
  apps,
  onChange,
}: {
  appId: string;
  apps: ShopifyApp[];
  onChange: (appId: string) => void;
}) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Shopify app</Label>
      {apps.length === 0 ? (
        <p className="text-wz-fg-3 m-0 text-[13px]">
          No Shopify app is registered yet.{" "}
          <Link
            className="text-wz-accent-2 hover:text-wz-accent-3"
            href="/stores/apps"
          >
            Register an app
          </Link>{" "}
          first.
        </p>
      ) : (
        <select
          className="bg-wz-panel border-wz-border text-wz-fg focus-visible:border-wz-accent h-9 w-full rounded-[8px] border px-2.5 outline-none"
          id={id}
          onChange={(event) => onChange(event.target.value)}
          value={appId}
        >
          {apps.map((app) => (
            <option key={app.id} value={app.id}>
              {app.name} ·{" "}
              {app.tokenMode === "EXPIRING"
                ? "expiring tokens"
                : "non-expiring tokens"}
            </option>
          ))}
        </select>
      )}
    </div>
  );
};

const DomainField = ({
  error,
  onChange,
  value,
}: {
  error: string;
  onChange: (value: string) => void;
  value: string;
}) => {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Shop domain</Label>
      <div
        className={cn(
          "bg-wz-panel border-wz-border focus-within:border-wz-accent flex h-9 items-center overflow-hidden rounded-[8px] border focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--wz-accent)_18%,transparent)]",
          error && "border-wz-red"
        )}
      >
        <input
          aria-invalid={Boolean(error)}
          autoComplete="off"
          className="text-wz-fg h-full min-w-0 flex-1 border-0 bg-transparent px-2.5 font-mono text-[13px] outline-none"
          id={id}
          onChange={(event) => onChange(event.target.value)}
          placeholder="your-store"
          spellCheck={false}
          value={value}
        />
        <span className="border-wz-active bg-wz-subtle text-wz-fg-4 flex h-full items-center border-l px-2.5 font-mono text-[13px]">
          {SHOPIFY_SUFFIX}
        </span>
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
};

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
            CARD,
            "text-wz-fg flex h-[38px] items-center gap-2 rounded-[8px] px-3",
            option.value === value && PICKED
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
  const [url, setUrl] = useState("");
  useEffect(() => {
    setUrl(`${window.location.origin}/api/shopify/oauth/callback`);
  }, []);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium">Redirect URL</span>
      <div className="flex gap-1.5">
        <code className="border-wz-active bg-wz-subtle text-wz-fg-3 flex h-9 min-w-0 flex-1 items-center overflow-hidden rounded-[8px] border px-2.5 font-mono text-[12px] whitespace-nowrap">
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
        Add it to the app's allowed redirection URLs in the Shopify Dev
        Dashboard first.
      </Hint>
    </div>
  );
};

const domainError = (method: ConnectMethod, list: string[], domain: string) => {
  if (method === "creds") {
    return list.length === 0 ? "Add at least one shop domain." : "";
  }
  return domain.trim() ? "" : "Enter the shop domain.";
};

const fieldErrors = ({
  domain,
  list,
  method,
  token,
}: {
  domain: string;
  list: string[];
  method: ConnectMethod;
  token: string;
}) => ({
  domain: domainError(method, list, domain),
  token:
    method === "token" && !token.trim()
      ? "Paste the Admin API access token."
      : "",
});

const failureTitle = (method: ConnectMethod, shop: string) =>
  method === "oauth"
    ? "Couldn't start the install"
    : `Couldn't connect ${toShopDomain(shop)}`;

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

function ConnectForm({
  onClose,
  onConnected,
  preset,
}: {
  onClose: () => void;
  onConnected: (storeIds: string[]) => Promise<void> | void;
  preset: ConnectPreset;
}) {
  const { organization, refresh } = useActiveOrganization();
  const organizationId = organization?.id ?? null;
  const apps = useShopifyApps(organizationId).data ?? [];
  const [method, setMethod] = useState<ConnectMethod>(preset.method ?? "token");
  const [appId, setAppId] = useState(preset.appId ?? "");
  const [environment, setEnvironment] = useState<Environment>(
    preset.environment ?? "PROD"
  );
  const [domain, setDomain] = useState(
    (preset.shop ?? "").replace(SHOPIFY_SUFFIX_PATTERN, "")
  );
  const [domains, setDomains] = useState(preset.shop ?? "");
  const [token, setToken] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState({ domain: "", token: "" });
  const [failure, setFailure] = useState<Failure | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const tokenId = useId();
  const domainsId = useId();
  const nameId = useId();
  const firstAppId = apps[0]?.id;
  const chosenApp = appId || firstAppId || "";

  const pick = (next: ConnectMethod) => {
    setMethod(next);
    setErrors({ domain: "", token: "" });
    setFailure(null);
  };

  const finish = async (storeIds: string[]) => {
    setPhase("done");
    await refresh();
    await onConnected(storeIds);
    setTimeout(onClose, DONE_HOLD_MS);
  };

  const connectToken = async (id: string) => {
    const { data } = await apiClient.shopifyStores.connectStaticToken({
      accessToken: token.trim(),
      environment,
      organizationId: id,
      shopDomain: toShopDomain(domain),
      ...(name.trim() ? { name: name.trim() } : {}),
    });
    await finish([data.id]);
  };

  const connectCredentials = async (id: string, list: string[]) => {
    const results: Awaited<
      ReturnType<typeof apiClient.shopifyStores.connectClientCredentials>
    >["data"] = [];
    for (let start = 0; start < list.length; start += DOMAINS_PER_REQUEST) {
      const { data } = await apiClient.shopifyStores.connectClientCredentials({
        appId: chosenApp,
        environment,
        organizationId: id,
        shopDomains: list.slice(start, start + DOMAINS_PER_REQUEST),
      });
      results.push(...data);
    }
    const connected = results.flatMap((result) =>
      result.ok && result.store ? [result.store.id] : []
    );
    const failed = results.filter((result) => !result.ok);
    if (failed.length === 0) {
      await finish(connected);
      return;
    }
    if (connected.length > 0) {
      await refresh();
      await onConnected(connected);
    }
    setPhase("idle");
    setDomains(failed.map((result) => result.shopDomain).join("\n"));
    setFailure({
      description: failed
        .map((result) => `${result.shopDomain}: ${result.error}`)
        .join(" · "),
      title:
        connected.length > 0
          ? `Connected ${connected.length} of ${results.length}. These failed and are left in the list:`
          : `Couldn't connect ${failed.length === 1 ? failed[0]?.shopDomain : `${failed.length} stores`}`,
    });
  };

  const beginOAuth = async (id: string) => {
    const { data } = await apiClient.shopifyStores.beginOAuth({
      appId: chosenApp,
      environment,
      organizationId: id,
      shopDomain: toShopDomain(domain),
      ...(name.trim() ? { name: name.trim() } : {}),
    });
    window.location.assign(data.authorizeUrl);
  };

  const submit = async () => {
    if (phase !== "idle" || !organizationId) {
      return;
    }
    const list = [
      ...new Set(
        domains.split(DOMAIN_SEPARATOR).map(toShopDomain).filter(Boolean)
      ),
    ];
    const next = fieldErrors({ domain, list, method, token });
    setErrors(next);
    if (next.domain || next.token || (method !== "token" && !chosenApp)) {
      return;
    }
    setFailure(null);
    setPhase("busy");
    try {
      if (method === "token") {
        await connectToken(organizationId);
      } else if (method === "creds") {
        await connectCredentials(organizationId, list);
      } else {
        await beginOAuth(organizationId);
      }
    } catch (cause) {
      setPhase("idle");
      setFailure({
        description: getApiErrorMessage(cause, "Try again."),
        title: failureTitle(method, list[0] ?? domain),
      });
    }
  };

  let buttonContent: ReactNode = (
    <span className="wz-swap">
      {failure ? "Try again" : SUBMIT_LABELS[method]}
    </span>
  );
  if (phase === "busy") {
    buttonContent = (
      <span className="wz-swap gap-1.5">
        <LoaderCircle aria-hidden="true" className="size-[15px] animate-spin" />
        {method === "oauth" ? "Opening Shopify…" : "Verifying with Shopify…"}
      </span>
    );
  } else if (phase === "done") {
    buttonContent = (
      <span className="wz-swap gap-1.5">
        <Check aria-hidden="true" className="size-[15px] stroke-[2.25]" />
        Connected
      </span>
    );
  }

  return (
    <>
      <SheetHeader className="gap-0.5 px-5 pt-[18px] pb-4">
        <SheetTitle>Connect store</SheetTitle>
        <SheetDescription>
          Add a Shopify store to Wizdek. You can change any of this later.
        </SheetDescription>
      </SheetHeader>
      <SheetBody className="gap-[22px] px-5 pt-[18px] pb-6">
        <MethodPicker method={method} onChange={pick} />
        {failure ? (
          <div
            className="wz-up flex gap-2.5 rounded-[10px] border p-3"
            role="alert"
            style={{
              background: "color-mix(in srgb, var(--wz-red) 8%, transparent)",
              borderColor: "color-mix(in srgb, var(--wz-red) 35%, transparent)",
            }}
          >
            <CircleAlert
              aria-hidden="true"
              className="text-wz-red-2 mt-px size-4 flex-none"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-[13px]">
              <span className="font-medium">{failure.title}</span>
              <span className="text-wz-fg-3 wrap-anywhere">
                {failure.description}
              </span>
            </div>
          </div>
        ) : null}
        <div className="flex flex-col gap-4">
          {method === "token" ? null : (
            <AppSelect appId={chosenApp} apps={apps} onChange={setAppId} />
          )}
          {method === "creds" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={domainsId}>Shop domains</Label>
              <Textarea
                aria-invalid={Boolean(errors.domain)}
                className="font-mono"
                id={domainsId}
                onChange={(event) => {
                  setDomains(event.target.value);
                  setErrors((current) => ({ ...current, domain: "" }));
                }}
                placeholder={"store-one.myshopify.com\nstore-two.myshopify.com"}
                rows={4}
                spellCheck={false}
                value={domains}
              />
              <FieldError>{errors.domain}</FieldError>
              <Hint>
                One per line. Each store is verified on its own, so one failure
                doesn't block the rest.
              </Hint>
            </div>
          ) : (
            <DomainField
              error={errors.domain}
              onChange={(value) => {
                setDomain(value);
                setErrors((current) => ({ ...current, domain: "" }));
              }}
              value={domain}
            />
          )}
          {method === "token" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={tokenId}>Admin API access token</Label>
              <Input
                aria-invalid={Boolean(errors.token)}
                autoComplete="off"
                className="h-9 font-mono"
                id={tokenId}
                onChange={(event) => {
                  setToken(event.target.value);
                  setErrors((current) => ({ ...current, token: "" }));
                }}
                placeholder="shpat_…"
                type="password"
                value={token}
              />
              <FieldError>{errors.token}</FieldError>
              <Hint>
                Stored encrypted. Write-only — it's never shown again, only
                replaced.
              </Hint>
            </div>
          ) : null}
          {method === "oauth" ? <RedirectUrl /> : null}
          <EnvironmentPicker onChange={setEnvironment} value={environment} />
          {method === "creds" ? null : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={nameId}>
                Display name{" "}
                <span className="text-wz-fg-4 font-normal">Optional</span>
              </Label>
              <Input
                className="h-9"
                id={nameId}
                maxLength={120}
                onChange={(event) => setName(event.target.value)}
                placeholder="Defaults to the shop name in Shopify"
                value={name}
              />
            </div>
          )}
        </div>
      </SheetBody>
      <SheetFooter className="bg-wz-subtle border-wz-active p-4">
        <Button
          className="h-9 px-3.5"
          disabled={phase !== "idle"}
          onClick={onClose}
          variant="secondary"
        >
          Cancel
        </Button>
        <Button
          aria-busy={phase !== "idle"}
          className="h-9 min-w-[212px] px-3.5"
          disabled={method !== "token" && apps.length === 0}
          onClick={submit}
        >
          {buttonContent}
        </Button>
      </SheetFooter>
    </>
  );
}
