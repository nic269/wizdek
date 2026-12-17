import type { ShopifyApp, Store } from "./store-labels";

export const NEW_APP = "new-app";
const SPLIT = /[\s,;]+/;
const DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const SHORT = /^[a-z0-9][a-z0-9-]*$/;
const SHOP_URL = /^(?:https?:\/\/)?([a-z0-9-]+\.myshopify\.com)(?:\/.*)?$/;
const ADMIN_URL =
  /^(?:https?:\/\/)?admin\.shopify\.com\/store\/([a-z0-9-]+)(?:\/.*)?$/;
const SCOPE = /^[a-z_]+$/;

export const shopDomains = (value: string) => [
  ...new Set(
    value
      .toLowerCase()
      .split(SPLIT)
      .filter(Boolean)
      .map((part) => {
        const shop =
          ADMIN_URL.exec(part)?.[1] ?? SHOP_URL.exec(part)?.[1] ?? part;
        return SHORT.test(shop) ? `${shop}.myshopify.com` : shop;
      })
  ),
];

export const parseScopes = (value: string) => [
  ...new Set(value.split(SPLIT).filter(Boolean)),
];

export const domainProblem = (list: string[], single: boolean) => {
  if (!list.length) {
    return "Enter the shop domain.";
  }
  if (single && list.length > 1) {
    return "Connect one store at a time with this option.";
  }
  const invalid = list.find((entry) => !DOMAIN.test(entry));
  return invalid
    ? `Check ${invalid}. Use a shop name or its myshopify.com domain.`
    : "";
};

export const newAppProblem = (
  clientId: string,
  secret: string,
  scopes: string[]
) => {
  if (clientId.trim().length < 8 || secret.trim().length < 8) {
    return "Enter the client ID and secret from the Shopify Dev Dashboard.";
  }
  if (scopes.length > 100 || scopes.some((value) => !SCOPE.test(value))) {
    return "Check the scopes. Use comma-separated names such as read_orders.";
  }
  return "";
};

export const suggestedEnvironment = (
  stores: Pick<Store, "shopDomain" | "environment" | "status">[],
  domains: string[]
) => {
  const [domain] = domains;
  if (domains.length === 1) {
    return (
      stores.find(
        (store) => store.shopDomain === domain && store.status !== "PENDING"
      )?.environment ?? "PROD"
    );
  }
  return "PROD";
};

export const suggestedApp = (
  apps: Pick<ShopifyApp, "id">[],
  stores: Pick<Store, "appId" | "shopDomain" | "strategy">[],
  domain?: string
) => {
  const previous = stores.find((store) => store.shopDomain === domain)?.appId;
  if (previous && apps.some((app) => app.id === previous)) {
    return previous;
  }
  if (apps.length === 0) {
    return NEW_APP;
  }
  return apps.length === 1 ? (apps[0]?.id ?? "") : "";
};

export const suggestedMethod = (
  stores: Pick<Store, "appId" | "shopDomain" | "strategy">[],
  appId: string,
  domain?: string
) => {
  const linked = stores.filter((store) => store.appId === appId);
  const previous = linked.find((store) => store.shopDomain === domain);
  const oauth = previous
    ? previous.strategy === "OAUTH"
    : linked.length > 0 && linked.every((store) => store.strategy === "OAUTH");
  return oauth ? "oauth" : "creds";
};
