import { ENVIRONMENT_LABELS, type Environment } from "@repo/design-system";
import { formatRelative, formatWhen } from "../lib/format";
import type { ShopifyApp, Store } from "../lib/queries";

export type { ShopifyApp, Store } from "../lib/queries";

export const ENVIRONMENTS = ["PROD", "STAGING", "DEV"] as const;

export const ENVIRONMENT_OPTIONS = ENVIRONMENTS.map((value) => ({
  label: ENVIRONMENT_LABELS[value],
  value,
}));

/** The dot of each environment in pickers. */
export const ENVIRONMENT_DOTS: Record<Environment, string> = {
  DEV: "var(--wz-fg-6)",
  PROD: "var(--wz-red)",
  STAGING: "var(--wz-cyan)",
};

export const STRATEGY_LABELS: Record<Store["strategy"], string> = {
  CLIENT_CREDENTIALS: "App credentials",
  OAUTH: "OAuth",
  STATIC_TOKEN: "Access token",
};

/** How the store is connected, as the edit drawer says it. */
export const connectionLabel = (store: Store, apps: readonly ShopifyApp[]) => {
  if (store.strategy === "STATIC_TOKEN") {
    return "Custom app · Admin API token";
  }
  const app = apps.find(({ id }) => id === store.appId);
  return `Shopify app · ${app?.name ?? "removed app"} · ${STRATEGY_LABELS[store.strategy]}`;
};

/** A store needs attention when it is not connected or misses its webhook secret. */
export const needsAttention = (store: Store) =>
  store.status === "RECONNECT_REQUIRED" ||
  store.status === "PENDING" ||
  (store.status === "CONNECTED" &&
    store.strategy === "STATIC_TOKEN" &&
    !store.hasWebhookSecret);

/** Stores connected by a pasted token sign webhooks with their own secret. */
export const usesOwnWebhookSecret = (store: Store) =>
  store.strategy === "STATIC_TOKEN";

export const STATUS_LOOK: Record<
  Store["status"],
  { dot: string; fg: string; label: string; tint: string }
> = {
  CONNECTED: {
    dot: "var(--wz-green)",
    fg: "var(--wz-green-2)",
    label: "Connected",
    tint: "var(--wz-green)",
  },
  DISCONNECTED: {
    dot: "var(--wz-dim)",
    fg: "var(--wz-fg-3)",
    label: "Disconnected",
    tint: "var(--wz-fg-6)",
  },
  PENDING: {
    dot: "var(--wz-dim)",
    fg: "var(--wz-fg-3)",
    label: "Waiting for install",
    tint: "var(--wz-fg-6)",
  },
  RECONNECT_REQUIRED: {
    dot: "var(--wz-amber)",
    fg: "var(--wz-amber-2)",
    label: "Reconnect required",
    tint: "var(--wz-amber)",
  },
};

/** The last thing that happened to the store, for the Activity column. */
export const activityOf = (store: Store) => {
  if (store.status === "DISCONNECTED") {
    return `Disconnected ${formatRelative(store.updatedAt)}`;
  }
  if (store.status === "PENDING") {
    return `Started ${formatRelative(store.createdAt)}`;
  }
  if (store.status === "RECONNECT_REQUIRED") {
    return store.lastHealthCheckAt
      ? `Check failed ${formatRelative(store.lastHealthCheckAt)}`
      : "Credentials refused";
  }
  if (store.lastHealthCheckAt) {
    return `Checked ${formatRelative(store.lastHealthCheckAt)}`;
  }
  return `Connected ${formatRelative(store.connectedAt ?? store.createdAt)}`;
};

/** "Today 09:41 · passed", as the health check row of the drawer says it. */
export const lastCheckOf = (store: Store) => {
  if (!store.lastHealthCheckAt) {
    return { label: "Not run yet", tone: "none" as const };
  }
  const failed =
    Boolean(store.lastHealthCheckError) ||
    store.status === "RECONNECT_REQUIRED";
  return {
    label: `${formatWhen(store.lastHealthCheckAt)} · ${failed ? "failed" : "passed"}`,
    tone: failed ? ("failed" as const) : ("passed" as const),
  };
};

export const isWriteScope = (scope: string) => scope.startsWith("write_");

export type ConnectMethod = "creds" | "oauth" | "token";

export const METHOD_OF: Record<Store["strategy"], ConnectMethod> = {
  CLIENT_CREDENTIALS: "creds",
  OAUTH: "oauth",
  STATIC_TOKEN: "token",
};

/** What the connect drawer opens with, such as a store to reconnect. */
export interface ConnectPreset {
  appId?: string | undefined;
  environment?: Environment | undefined;
  method?: ConnectMethod | undefined;
  shop?: string | undefined;
}

export const presetFor = (store: Store): ConnectPreset => ({
  appId: store.appId ?? undefined,
  environment: store.environment,
  method: METHOD_OF[store.strategy],
  shop: store.shopDomain,
});

const DATED_VERSION = /^\d{4}-\d{2}$/;

/** Shopify's Admin API versions, newest dated release first; "unstable" last. */
export const sortVersions = <T extends { handle: string }>(
  versions: readonly T[]
) =>
  [...versions].sort((a, b) => {
    const aDated = DATED_VERSION.test(a.handle);
    const bDated = DATED_VERSION.test(b.handle);
    if (aDated !== bDated) {
      return aDated ? -1 : 1;
    }
    return b.handle.localeCompare(a.handle);
  });

/** The newest supported dated release, which pickers mark as latest. */
export const latestVersion = (
  versions: readonly { handle: string; supported: boolean }[]
) =>
  sortVersions(versions).find(
    ({ handle, supported }) => supported && DATED_VERSION.test(handle)
  )?.handle;
