"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import { ENVIRONMENT_LABELS } from "@repo/design-system";
import { formatDateTime } from "../lib/format";
import { STATUS_LOOK, STRATEGY_LABELS, type Store } from "./store-labels";

/** Stores whose app can reconnect them without anyone pasting a new token. */
export const reconnectsInPlace = (store: Store) =>
  store.strategy !== "STATIC_TOKEN" && store.appId !== null;

/**
 * Reconnects through the store's app: app credentials get a new token right
 * away; OAuth sends the browser to Shopify's install screen. Returns false
 * when the page is leaving for Shopify.
 */
export const reconnectStore = async (store: Store) => {
  if (!store.appId) {
    throw new Error("The app this store was connected through was removed.");
  }
  if (store.strategy === "OAUTH") {
    const { data } = await apiClient.shopifyStores.beginOAuth({
      appId: store.appId,
      environment: store.environment,
      organizationId: store.organizationId,
      shopDomain: store.shopDomain,
    });
    window.location.assign(data.authorizeUrl);
    return false;
  }
  const { data } = await apiClient.shopifyStores.connectClientCredentials({
    appId: store.appId,
    environment: store.environment,
    organizationId: store.organizationId,
    shopDomains: [store.shopDomain],
  });
  const [result] = data;
  if (!result?.ok) {
    throw new Error(result?.error ?? `${store.name} did not answer.`);
  }
  return true;
};

/** Checks a store; a check that fails throws Shopify's reason. */
export const checkStore = async (store: Store) => {
  const { data } = await apiClient.shopifyStores.checkHealth({
    storeId: store.id,
  });
  if (!data.ok) {
    throw new Error(data.error ?? `${store.name} did not answer.`);
  }
  return data.store;
};

/** Runs one request per store and sorts out which failed and why. */
export const forEachStore = async (
  stores: readonly Store[],
  run: (store: Store) => Promise<unknown>
) => {
  const results = await Promise.allSettled(stores.map(run));
  const failed = results.flatMap((result, index) => {
    const store = stores[index];
    return result.status === "rejected" && store
      ? [
          {
            reason: getApiErrorMessage(result.reason, "It did not answer."),
            store,
          },
        ]
      : [];
  });
  return { failed, succeeded: stores.length - failed.length };
};

/** "Evisu JP: token revoked" for the first few, then "and 3 more". */
export const describeFailures = (
  failed: readonly { reason: string; store: Store }[]
) => {
  const shown = failed
    .slice(0, 3)
    .map(({ reason, store }) => `${store.name}: ${reason}`);
  const rest = failed.length - shown.length;
  return rest > 0
    ? `${shown.join(" · ")} · and ${rest} more`
    : shown.join(" · ");
};

const CSV_SPECIAL = /[",\n]/;

const csvCell = (value: string) =>
  CSV_SPECIAL.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/** Downloads the stores as CSV; no token or secret is part of a store. */
export const downloadStoresCsv = (stores: readonly Store[]) => {
  const rows = [
    [
      "Name",
      "Domain",
      "Environment",
      "Status",
      "API version",
      "Connection",
      "Last health check",
    ],
    ...stores.map((store) => [
      store.name,
      store.shopDomain,
      ENVIRONMENT_LABELS[store.environment],
      STATUS_LOOK[store.status].label,
      store.apiVersion,
      STRATEGY_LABELS[store.strategy],
      store.lastHealthCheckAt ? formatDateTime(store.lastHealthCheckAt) : "",
    ]),
  ];
  const csv = `${rows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `stores-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  return link.download;
};
