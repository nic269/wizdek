import { describe, expect, it } from "vitest";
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

const store = {
  appId: "app-a",
  shopDomain: "demo.myshopify.com",
  strategy: "OAUTH",
  environment: "STAGING",
  status: "CONNECTED",
} as const;
describe("Connect store", () => {
  it("normalizes Shopify links and de-duplicates a paste in order", () => {
    expect(
      shopDomains(
        "Demo\nhttps://demo.myshopify.com/admin, ADMIN.SHOPIFY.COM/store/demo-eu/products; demo-eu"
      )
    ).toEqual(["demo.myshopify.com", "demo-eu.myshopify.com"]);
    expect(
      domainProblem(shopDomains("https://example.com"), false)
    ).toBeTruthy();
    expect(domainProblem(shopDomains("one two"), true)).toContain("one store");
  });
  it("avoids guessing between apps and preselects a previous store's app", () => {
    const apps = [{ id: "app-a" }, { id: "app-b" }];
    expect(suggestedApp([], [])).toBe(NEW_APP);
    expect(suggestedApp([{ id: "a" }], [])).toBe("a");
    expect(suggestedApp(apps, [store])).toBe("");
    expect(suggestedApp(apps, [store], store.shopDomain)).toBe("app-a");
    expect(suggestedMethod([store], "app-a")).toBe("oauth");
    expect(suggestedMethod([store], "app-b")).toBe("creds");
    expect(suggestedEnvironment([store], [store.shopDomain])).toBe("STAGING");
    expect(suggestedEnvironment([store], ["new.myshopify.com"])).toBe("PROD");
  });
  it("validates credentials and only accepts scope handles", () => {
    expect(parseScopes("read_orders, write_orders read_orders")).toEqual([
      "read_orders",
      "write_orders",
    ]);
    expect(newAppProblem("client-id", "a-secret", [])).toBe("");
    expect(
      newAppProblem("client-id", "a-secret", ["read-orders"])
    ).toBeTruthy();
    expect(newAppProblem("client-id", "", [])).toBeTruthy();
  });
});
