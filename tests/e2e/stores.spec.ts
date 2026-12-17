import { createHmac } from "node:crypto";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { observeDrawerSlides } from "./support/drawer-motion";
import { E2E_SHOPIFY_ACCESS_TOKEN } from "./support/fake-shopify";
import { optionLabels, pickOption } from "./support/select";
import {
  connectStoreWithToken,
  createOrganization,
  createTestSuffix,
  selectAllRows,
  signUp,
  startSelecting,
} from "./support/user-flows";

const SIGN_IN_URL_PATTERN = /\/sign-in/;
const SAVE_CHANGES = /^Save changes$/i;
const STORES_URL_PATTERN = /\/stores$/;
const STORES_CSV_PATTERN = /^stores-\d{4}-\d{2}-\d{2}\.csv$/;
const STORE_URL_PATTERN = /\/stores\?store=/;

async function expectInlineRow(...controls: Locator[]) {
  const centers = await Promise.all(
    controls.map((control) =>
      control.evaluate((element) => {
        const { top, height } = element.getBoundingClientRect();
        return top + height / 2;
      })
    )
  );
  expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
}

async function expectSidebarStoreCount(
  page: Page,
  organizationName: string,
  count: number
) {
  const organization = page.getByRole("button", {
    name: `Switch organization, current ${organizationName}`,
  });
  await expect(organization).toContainText(
    `${count} ${count === 1 ? "store" : "stores"}`
  );
}

test("an unverified embedded visit cannot supply its own connection status", async ({
  request,
}) => {
  const response = await request.get(
    "/shopify/app?shop=unknown.myshopify.com",
    {
      headers: {
        "x-wizdek-shopify-launch": JSON.stringify({
          shop: "unknown.myshopify.com",
          status: "CONNECTED",
          resume: false,
        }),
      },
    }
  );
  expect(response.status()).toBe(200);
  expect(await response.text()).toContain("Check connection in Wizdek");
  expect(response.headers()["content-security-policy"]).toBe(
    "frame-ancestors https://admin.shopify.com"
  );
});

test("signed-out visitors are sent to sign-in from the stores page", async ({
  page,
}) => {
  await page.goto("/stores");
  await expect(page).toHaveURL(SIGN_IN_URL_PATTERN);
});

test("an owner connects, disconnects, reconnects, and permanently deletes a store", async ({
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  const shop = `e2e-${suffix}`.toLowerCase();
  const shopDomain = `${shop}.myshopify.com`;

  await signUp({
    email: `stores-owner-${suffix}@example.com`,
    name: "Stores Owner",
    page,
  });
  const organizationName = `Stores Studio ${suffix}`;
  await createOrganization({ name: organizationName, page });

  // A new organization opens on the setup checklist.
  await expect(
    page.getByRole("heading", { name: "Welcome to Wizdek, Stores" })
  ).toBeVisible();
  const setup = page.getByRole("region", { name: "Get Wizdek set up" });
  await expect(setup).toContainText("1 of 4 done");
  await expect(
    setup.getByRole("link", { name: "Connect a store" })
  ).toHaveAttribute("href", "/stores/new");

  await page.goto("/stores");
  await expect(page.getByText("No stores connected yet")).toBeVisible();

  await connectStoreWithToken({
    accessToken: E2E_SHOPIFY_ACCESS_TOKEN,
    page,
    shopDomain,
  });

  await expect(page).toHaveURL(STORES_URL_PATTERN);
  const row = page.getByTestId(`store-${shopDomain}`);
  await expect(row).toContainText("Fake Store");
  await expect(row).toContainText("Connected");
  await expect(row).toContainText(shopDomain);
  await expect(row).toContainText("New");
  await expect(row.getByRole("button", { name: "Reconnect" })).toHaveCount(0);
  await expectSidebarStoreCount(page, organizationName, 1);

  // Disconnect from the selection dock.
  await startSelecting(page, testInfo);
  await row.getByRole("checkbox", { name: "Select Fake Store" }).click();
  const dock = page.getByRole("toolbar", {
    name: "Actions for the selection",
  });
  await expect(dock).toContainText("1 selected");
  await dock.getByRole("button", { name: "Disconnect" }).click();
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toContainText("Disconnect 1 store?");
  await expect(confirmation).toContainText("production store");
  await confirmation
    .getByRole("button", { name: "Disconnect 1 store" })
    .click();
  await expect(row).toContainText("Disconnected");
  await expect(dock).toHaveCount(0);
  await expectSidebarStoreCount(page, organizationName, 1);

  // A disconnected store has no token, so its API version waits for one.
  await row.getByRole("button", { name: "Edit Fake Store" }).click();
  const disconnected = page.getByRole("dialog");
  await expect(disconnected).toContainText("Disconnected.");
  await expect(disconnected.getByLabel("API version")).toBeDisabled();
  await expect(
    disconnected.getByRole("button", { name: SAVE_CHANGES })
  ).toBeDisabled();
  await disconnected
    .getByRole("button", { exact: true, name: "Cancel" })
    .click();
  await expect(disconnected).toHaveCount(0);

  // A store connected by token reconnects through the connect drawer.
  await row.getByRole("button", { name: "Reconnect" }).click();
  const connect = page.getByRole("dialog", { name: "Connect store" });
  await expect(connect.getByLabel("Shop domain", { exact: true })).toHaveValue(
    shop
  );
  await connect
    .getByLabel("Admin API access token")
    .fill(E2E_SHOPIFY_ACCESS_TOKEN);
  await connect.getByRole("button", { name: "Connect store" }).click();
  await expect(connect).toHaveCount(0);
  await expect(row).toContainText("Connected");

  // Delete from the drawer, with an inline confirm that can be kept.
  await row.getByRole("button", { name: "Edit Fake Store" }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { exact: true, name: "Delete" }).click();
  await expect(drawer.getByRole("alert")).toContainText(
    "Delete Fake Store? Flows that target it stop running."
  );
  await drawer.getByRole("button", { name: "Keep" }).click();
  await expect(
    drawer.getByRole("button", { name: SAVE_CHANGES })
  ).toBeVisible();
  await drawer.getByRole("button", { exact: true, name: "Delete" }).click();
  await drawer.getByRole("button", { name: "Delete store" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await expectSidebarStoreCount(page, organizationName, 0);
  await page.reload();
  await expect(page.getByText("No stores connected yet")).toBeVisible();
  await expect(page.locator("body")).not.toContainText(
    E2E_SHOPIFY_ACCESS_TOKEN
  );
});

test("an owner edits a store, changes its API version and copies masked credentials", async ({
  browserName,
  context,
  page,
}, testInfo) => {
  test.skip(browserName !== "chromium", "Clipboard access needs Chromium.");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const suffix = createTestSuffix(testInfo);
  const shopDomain = `e2e-edit-${suffix}.myshopify.com`.toLowerCase();

  await signUp({
    email: `stores-editor-${suffix}@example.com`,
    name: "Stores Editor",
    page,
  });
  await createOrganization({ name: `Stores Edit ${suffix}`, page });
  await connectStoreWithToken({
    accessToken: E2E_SHOPIFY_ACCESS_TOKEN,
    page,
    shopDomain,
  });
  await expect(page).toHaveURL(STORES_URL_PATTERN);

  const edit = page
    .getByTestId(`store-${shopDomain}`)
    .getByRole("button", { name: "Edit Fake Store" });
  const slides = await observeDrawerSlides(page);
  await edit.click();
  await expect(page).toHaveURL(STORE_URL_PATTERN);
  const drawer = page.getByRole("dialog");
  const save = drawer.getByRole("button", { name: SAVE_CHANGES });
  const name = drawer.getByLabel("Store name", { exact: true });
  const version = drawer.getByLabel("API version", { exact: true });
  await expect(save).toBeDisabled();
  await expect(drawer).toContainText("Custom app · Admin API token");
  await expect(drawer.getByText("Missing", { exact: true })).toBeVisible();
  await expect.poll(() => slides.jsonValue()).toContain("open");
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect.poll(() => slides.jsonValue()).toContain("close");
  await expect(page).toHaveURL(STORES_URL_PATTERN);
  await edit.click();
  await name.fill("EVISU staging");
  await drawer.getByRole("button", { name: "Replace webhook secret" }).click();
  await drawer
    .getByLabel("Webhook secret", { exact: true })
    .fill("fixture-webhook-secret");
  expect(await optionLabels(version)).toContain("2026-07 · latest");
  await pickOption(version, "2026-04");
  const [saved] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        new URL(response.url()).pathname.endsWith("/settings")
    ),
    save.click(),
  ]);
  expect(saved.ok()).toBe(true);
  expect(saved.request().postDataJSON()).toEqual({
    apiVersion: "2026-04",
    name: "EVISU staging",
    webhookSecret: "fixture-webhook-secret",
  });
  await expect(drawer.getByRole("button", { name: "Saved" })).toBeVisible();
  await expect(drawer).toHaveCount(0);
  await page.reload();
  await page
    .getByTestId(`store-${shopDomain}`)
    .getByRole("button", { name: "Edit EVISU staging" })
    .click();
  await expect(name).toHaveValue("EVISU staging");
  await expect(version).toContainText("2026-04");
  await expect(save).toBeDisabled();
  await expect(drawer.getByText("Missing", { exact: true })).toHaveCount(0);

  const copyWebhook = drawer.getByRole("button", {
    name: "Copy webhook secret",
  });
  await expectInlineRow(
    copyWebhook,
    drawer.getByRole("button", { name: "Replace webhook secret" })
  );
  await copyWebhook.click();
  await expect(copyWebhook.getByRole("status")).toHaveText("Copied");
  await expect(
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Webhook secret copied" })
  ).toHaveCount(0);
  await expect(
    page.evaluate(() => navigator.clipboard.readText())
  ).resolves.toBe("fixture-webhook-secret");

  const copyToken = drawer.getByRole("button", { name: "Copy access token" });
  await copyToken.click();
  await expect(copyToken.getByRole("status")).toHaveText("Copied");
  await expect(
    page.evaluate(() => navigator.clipboard.readText())
  ).resolves.toBe(E2E_SHOPIFY_ACCESS_TOKEN);
  await expect(page.locator("body")).not.toContainText(
    E2E_SHOPIFY_ACCESS_TOKEN
  );

  await page.route(
    "**/api/shopify/stores/*/secrets/reveal",
    (route) => route.fulfill({ status: 503 }),
    { times: 1 }
  );
  await copyToken.click();
  // A failed copy resets the control and says why in a toast.
  await expect(
    page
      .locator('[data-sonner-toast][data-type="error"]')
      .filter({ hasText: "Couldn't copy" })
  ).toHaveCount(1);
  await expect(copyToken.getByRole("status")).toHaveText("");
  // Error toasts stay until dismissed.
  await page
    .locator('[data-sonner-toast][data-type="error"]')
    .getByRole("button", { name: "Close toast" })
    .click();

  // Health check runs from the drawer.
  await drawer.getByRole("button", { name: "Check now" }).click();
  await expect(drawer).toContainText("Healthy ·");

  // Deleting keeps the draft until it is confirmed.
  await name.fill("Draft before deletion");
  await drawer.getByRole("button", { exact: true, name: "Delete" }).click();
  await drawer.getByRole("button", { name: "Keep" }).click();
  await expect(name).toHaveValue("Draft before deletion");
  await expect(save).toBeEnabled();
  await drawer.getByRole("button", { exact: true, name: "Delete" }).click();
  await drawer.getByRole("button", { name: "Delete store" }).click();
  const toaster = page.locator("[data-sonner-toaster]");
  await expect(
    toaster.getByText("EVISU staging deleted", { exact: true })
  ).toBeVisible();
  await expect(toaster).toHaveAttribute("data-x-position", "center");
  await expect(toaster).toHaveAttribute("data-y-position", "top");
  await expect(drawer).toHaveCount(0);
  await expect(page).toHaveURL(STORES_URL_PATTERN);
  await expect(page.getByTestId(`store-${shopDomain}`)).toHaveCount(0);
});

test("a manager can discard a draft, then retry all changed settings after a failed save", async ({
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  const domain = `domain-${suffix}.myshopify.com`;
  const updatedDomain = `updated-${suffix}.myshopify.com`;
  await signUp({
    email: `credentials-${suffix}@example.com`,
    name: "Store Manager",
    page,
  });
  await createOrganization({ name: `Credentials ${suffix}`, page });
  await connectStoreWithToken({
    accessToken: E2E_SHOPIFY_ACCESS_TOKEN,
    page,
    shopDomain: domain,
  });
  const edit = page.getByRole("button", { name: "Edit Fake Store" });
  await edit.click();
  const drawer = page.getByRole("dialog");
  const save = drawer.getByRole("button", { name: SAVE_CHANGES });
  const cancel = drawer.getByRole("button", { exact: true, name: "Cancel" });
  const name = drawer.getByRole("textbox", { exact: true, name: "Store name" });
  const domainInput = drawer.getByRole("textbox", {
    exact: true,
    name: "Store domain",
  });
  const token = drawer.getByLabel("Access token", { exact: true });
  const webhook = drawer.getByLabel("Webhook secret", { exact: true });
  const version = drawer.getByLabel("API version", { exact: true });
  const environment = drawer.getByRole("tablist", { name: "Environment" });
  const staging = environment.getByRole("tab", {
    exact: true,
    name: "Staging",
  });
  await expect(save).toBeDisabled();
  await name.fill("Draft");
  await expect(save).toBeEnabled();
  await name.fill("Fake Store");
  await expect(save).toBeDisabled();
  await staging.click();
  await expect(save).toBeEnabled();
  await domainInput.fill(updatedDomain);
  await drawer.getByRole("button", { name: "Replace access token" }).click();
  await token.fill(E2E_SHOPIFY_ACCESS_TOKEN);
  await cancel.click();
  await expect(drawer).toHaveCount(0);
  await edit.click();
  await expect(domainInput).toHaveValue(domain);
  await expect(token).toHaveCount(0);
  await expect(staging).toHaveAttribute("aria-selected", "false");
  await expect(save).toBeDisabled();

  // The footer stays put while the body scrolls.
  const footerPosition = () =>
    save.evaluate((button) => button.getBoundingClientRect().bottom);
  await name.scrollIntoViewIfNeeded();
  const initialBottom = await footerPosition();
  await drawer.getByText("Access scopes").scrollIntoViewIfNeeded();
  await expect(
    drawer.getByRole("button", { exact: true, name: "Delete" })
  ).toBeInViewport();
  expect(await footerPosition()).toBeCloseTo(initialBottom, 1);

  await name.fill("Updated credentials");
  await staging.click();
  await domainInput.fill(updatedDomain);
  await drawer.getByRole("button", { name: "Replace access token" }).click();
  await token.fill("invalid-fixture-token");
  await drawer.getByRole("button", { name: "Replace webhook secret" }).click();
  await webhook.fill("pending-fixture-webhook");
  await pickOption(version, "2026-04");
  await save.click();
  await expect(
    page.locator('[data-sonner-toast][data-type="error"]')
  ).toBeVisible();
  await expect(save).toBeEnabled();
  await expect(name).toHaveValue("Updated credentials");
  await expect(domainInput).toHaveValue(updatedDomain);
  await expect(token).toHaveValue("invalid-fixture-token");
  await expect(webhook).toHaveValue("pending-fixture-webhook");
  await expect(version).toContainText("2026-04");
  await expect(page.getByTestId(`store-${domain}`)).toContainText("Fake Store");

  await token.fill(E2E_SHOPIFY_ACCESS_TOKEN);
  const [saved] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        new URL(response.url()).pathname.endsWith("/settings")
    ),
    save.click(),
  ]);
  expect(saved.ok()).toBe(true);
  expect(saved.request().postDataJSON()).toEqual({
    accessToken: E2E_SHOPIFY_ACCESS_TOKEN,
    apiVersion: "2026-04",
    environment: "STAGING",
    name: "Updated credentials",
    shopDomain: updatedDomain,
    webhookSecret: "pending-fixture-webhook",
  });
  await expect(drawer).toHaveCount(0);
  await page.reload();
  const row = page.getByTestId(`store-${updatedDomain}`);
  await expect(row).toContainText("Updated credentials");
  await row.getByRole("button", { name: "Edit Updated credentials" }).click();
  await expect(domainInput).toHaveValue(updatedDomain);
  await expect(version).toContainText("2026-04");
  await expect(staging).toHaveAttribute("aria-selected", "true");
  await expect(
    drawer.getByRole("button", { name: "Copy webhook secret" })
  ).toBeVisible();
  await expect(save).toBeDisabled();
});

test("stores filter by search and view, and export the selection", async ({
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  const first = `filter-a-${suffix}.myshopify.com`.toLowerCase();
  const second = `filter-b-${suffix}.myshopify.com`.toLowerCase();
  await signUp({
    email: `stores-filter-${suffix}@example.com`,
    name: "Stores Filter",
    page,
  });
  await createOrganization({ name: `Stores Filter ${suffix}`, page });
  for (const shopDomain of [first, second]) {
    await connectStoreWithToken({
      accessToken: E2E_SHOPIFY_ACCESS_TOKEN,
      page,
      shopDomain,
    });
  }
  const search = page.getByRole("searchbox", { name: "Search stores" });
  await search.fill("filter-a-");
  await expect(page.getByTestId(`store-${first}`)).toBeVisible();
  await expect(page.getByTestId(`store-${second}`)).toHaveCount(0);
  await search.fill("nothing-like-this");
  await expect(
    page.getByText("No stores match “nothing-like-this”.")
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByTestId(`store-${second}`)).toBeVisible();

  await page.getByRole("tab", { name: "Staging" }).click();
  await expect(page.getByText("No stores in this view.")).toBeVisible();
  await page.getByRole("tab", { name: "All" }).click();

  await selectAllRows(page, testInfo, "Select all stores");
  const dock = page.getByRole("toolbar", {
    name: "Actions for the selection",
  });
  await expect(dock).toContainText("2 selected");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dock.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(STORES_CSV_PATTERN);
  await dock.getByRole("button", { name: "Clear selection" }).click();
  await expect(dock).toHaveCount(0);
});

test("the sidebar's add button reopens the connect drawer after it was closed", async ({
  isMobile,
  page,
}, testInfo) => {
  test.skip(isMobile, "Phones have no sidebar; the page has its own button.");
  const suffix = createTestSuffix(testInfo);
  await signUp({
    email: `stores-add-${suffix}@example.com`,
    name: "Stores Owner",
    page,
  });
  await createOrganization({ name: `Stores add ${suffix}`, page });
  await page.goto("/stores");
  const drawer = page.getByRole("dialog", { name: "Connect store" });
  for (const attempt of [1, 2]) {
    const header = page.locator(".group\\/head:visible", { hasText: "Stores" });
    await header.hover();
    await header.getByRole("link", { name: "Connect a store" }).click();
    await expect(drawer, `attempt ${attempt}`).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(STORES_URL_PATTERN);
  }
});

test("connects with an inline app, reuses it for multiple stores and finishes Shopify approval", async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const suffix = createTestSuffix(testInfo);
  await signUp({
    email: `connect-${suffix}@example.com`,
    name: "Morgan Lee",
    page,
  });
  await createOrganization({
    name: `Northwind ${testInfo.project.name === "mobile" ? "Labs" : "Studio"} ${suffix.slice(-4)}`,
    page,
  });
  await page.goto("/stores/new");
  const drawer = page.getByRole("dialog", { name: "Connect store" });
  const domain = drawer.getByLabel("Shop domain", { exact: true });
  await domain.fill("northwind");
  await expect(drawer.getByLabel("Client ID", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.screenshot({
    path: testInfo.outputPath("add-app.png"),
    scale: "css",
    animations: "disabled",
  });
  const urls = drawer.getByRole("button", { name: "Shopify app URLs" });
  await urls.click();
  await expect(
    drawer.getByText(new URL("/shopify/app", page.url()).href, { exact: true })
  ).toBeVisible();
  await expect(
    drawer.getByRole("button", { name: "Copy Allowed redirection URLs" })
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("shopify-urls.png"),
    scale: "css",
    animations: "disabled",
  });
  await urls.click();
  await drawer.getByLabel("Client ID", { exact: true }).fill("fake-client-id");
  await drawer.getByLabel("Client secret").fill("fake-client-secret");
  await drawer.getByRole("button", { name: "Staging" }).click();
  await drawer
    .getByRole("button", { name: "Connect store", exact: true })
    .click();
  await expect(drawer).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId("store-northwind.myshopify.com")).toContainText(
    "Connected"
  );
  await page.goto("/stores/new");
  await domain.fill("northwind-eu");
  await expect(drawer.getByRole("combobox")).toContainText("northwind app");
  await page.screenshot({
    path: testInfo.outputPath("saved-app.png"),
    scale: "css",
    animations: "disabled",
  });
  await drawer.getByRole("combobox").click();
  await page.getByRole("option", { name: "+ Add another app" }).click();
  await drawer.getByLabel("Client ID", { exact: true }).fill("fake-client-id");
  await expect(drawer.getByLabel("Client secret")).toHaveCount(0);
  await drawer
    .getByRole("button", { name: "Already saved. Use northwind app" })
    .click();
  await expect(domain).toHaveValue("northwind-eu");
  await drawer.getByRole("button", { name: "Add multiple" }).click();
  await drawer
    .getByLabel("Shop domains")
    .fill("northwind-eu\nnorthwind-uk\nnorthwind-uk.myshopify.com");
  await drawer.getByRole("button", { name: "Connect 2 stores" }).click();
  await expect(drawer).toHaveCount(0);
  for (const country of ["eu", "uk"]) {
    await expect(
      page.getByTestId(`store-northwind-${country}.myshopify.com`)
    ).toContainText("Connected");
  }

  const shop = `partner-${testInfo.parallelIndex}-${suffix.slice(-6)}.myshopify.com`;
  await page.route("https://*.myshopify.com/**", async (route) => {
    const url = new URL(route.request().url());
    const callback = new URL(url.searchParams.get("redirect_uri") ?? "");
    expect(callback.origin).toBe(new URL(page.url()).origin);
    expect(callback.pathname).toBe("/api/shopify/oauth/callback");
    expect(url.hostname).toBe(shop);
    const state = url.searchParams.get("state") ?? "";
    const query = new URLSearchParams({
      code: "qa-code",
      shop,
      state,
      timestamp: String(Math.floor(Date.now() / 1000)),
    });
    query.set(
      "hmac",
      createHmac("sha256", "fake-client-secret")
        .update(query.toString())
        .digest("hex")
    );
    callback.search = query.toString();
    await route.fulfill({
      status: 302,
      headers: { location: callback.toString() },
    });
  });
  await page.goto("/stores/new");
  await domain.fill(shop);
  await drawer.getByRole("tab", { name: "Different organizations" }).click();
  await expect(
    drawer.getByText("/api/shopify/oauth/callback", { exact: false })
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("shopify-approval.png"),
    scale: "css",
    animations: "disabled",
  });
  await drawer.getByRole("button", { name: "Continue to Shopify" }).click();
  await expect(page.getByTestId(`store-${shop}`)).toContainText("Connected", {
    timeout: 25_000,
  });

  // Serve the Next.js page in a simulated cross-origin Admin iframe.
  const now = Math.floor(Date.now() / 1000);
  const payload = [
    { alg: "HS256" },
    {
      aud: "fake-client-id",
      dest: `https://${shop}`,
      iss: `https://${shop}/admin`,
      exp: now + 60,
      nbf: now - 1,
      iat: now,
    },
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");
  const signature = createHmac("sha256", "fake-client-secret")
    .update(payload)
    .digest("base64url");
  const response = await page.request.get(
    `/shopify/app?embedded=1&shop=${shop}&id_token=${payload}.${signature}`,
    { maxRedirects: 0 }
  );
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(response.headers()["referrer-policy"]).toBe("no-referrer");
  const status = await page.request.post("/api/shopify/app/status", {
    form: { shop, id_token: `${payload}.${signature}` },
  });
  expect(await status.json()).toEqual({
    shop,
    status: "CONNECTED",
    resume: false,
  });
  const invalid = await page.request.post("/api/shopify/app/status", {
    form: { shop, id_token: `${payload}.${signature}bad` },
  });
  expect(await invalid.json()).toBeNull();
  expect(response.headers()["content-security-policy"]).toContain(
    `frame-ancestors https://admin.shopify.com https://${shop}`
  );
  await page.route("https://wizdek.test/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/home") {
      await route.fulfill({ response });
    } else {
      await route.fulfill({
        response: await page.request.get(url.pathname + url.search),
      });
    }
  });
  await page.route("https://admin.shopify.com/fixture", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<meta name="viewport" content="width=device-width"><iframe style="border:0;width:100%;height:95vh" src="https://wizdek.test/home"></iframe>',
    })
  );
  await page.goto("https://admin.shopify.com/fixture");
  const home = page.frameLocator("iframe");
  await expect(home.getByRole("heading", { name: "Connected" })).toBeVisible();
  await expect(home.getByText(shop)).toBeVisible();
  await expect(home.getByRole("link", { name: "Open Wizdek" })).toHaveAttribute(
    "href",
    "/stores"
  );
  await expect(home.getByRole("link", { name: "Open Wizdek" })).toHaveAttribute(
    "target",
    "_blank"
  );
  await page.screenshot({
    path: testInfo.outputPath("embedded.png"),
    scale: "css",
  });
});
