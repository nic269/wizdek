import { expect, type Locator, type Page, test } from "@playwright/test";
import { observeDrawerSlides } from "./support/drawer-motion";
import { E2E_SHOPIFY_ACCESS_TOKEN } from "./support/fake-shopify";
import {
  connectStoreWithToken,
  createOrganization,
  createTestSuffix,
  openShellNavigation,
  signUp,
} from "./support/user-flows";

const SIGN_IN_URL_PATTERN = /\/sign-in/;
const DELETE_FROM_DRAWER = /^Delete /;
const SAVE_CHANGES = /^Save changes$/i;
const STORES_URL_PATTERN = /\/stores$/;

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

async function expectSwitchPosition(integration: Locator, checked: boolean) {
  await expect
    .poll(() =>
      integration.evaluate((track, on) => {
        const thumb = track.querySelector('[data-slot="switch-thumb"]');
        if (!thumb) {
          return false;
        }
        const button = track.getBoundingClientRect();
        const knob = thumb.getBoundingClientRect();
        const end = on ? button.right - knob.right : knob.left - button.left;
        const top = knob.top - button.top;
        const bottom = button.bottom - knob.bottom;
        return (
          button.width === 34 &&
          button.height === 20 &&
          knob.width === 16 &&
          end >= 0 &&
          top >= 0 &&
          bottom >= 0 &&
          Math.abs(top - bottom) <= 1 &&
          Math.abs(end - top) <= 1
        );
      }, checked)
    )
    .toBe(true);
}

async function expectSidebarStoreCount(
  page: Page,
  organizationName: string,
  count: number
) {
  const opened = await openShellNavigation(page);
  const organization = page.getByRole("button", {
    name: `Switch organization, current ${organizationName}`,
  });
  await expect(organization).toContainText(
    `${count} ${count === 1 ? "store" : "stores"}`
  );
  if (opened) {
    await page.getByRole("button", { name: "Close navigation" }).click();
  }
}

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
  await expect(page.getByText("No stores connected")).toBeVisible();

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
  await expect(
    row.getByRole("button", { name: "Check health of Fake Store" })
  ).toHaveCount(0);
  const integration = row.getByRole("switch");
  await expect(integration).toBeChecked();
  await expectSwitchPosition(integration, true);
  await expectSidebarStoreCount(page, organizationName, 1);
  await integration.click();
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toContainText(shopDomain);
  await confirmation.getByRole("button", { name: "Disconnect store" }).click();
  await expect(row).toContainText("Disconnected");
  await expect(integration).not.toBeChecked();
  await expectSwitchPosition(integration, false);
  await expectSidebarStoreCount(page, organizationName, 1);
  await row.getByRole("button", { name: "Edit Fake Store" }).click();
  const disconnected = page.getByRole("dialog");
  const version = disconnected.getByRole("textbox", { name: "API version" });
  const token = disconnected.getByLabel("Access token", { exact: true });
  const initialVersion = await version.inputValue();
  await expect(version).toBeDisabled();
  await token.fill(E2E_SHOPIFY_ACCESS_TOKEN);
  await version.fill("2026-04");
  await token.fill("");
  await expect(version).toBeEnabled();
  await version.fill(initialVersion);
  await expect(
    disconnected.getByRole("button", { name: SAVE_CHANGES })
  ).toBeDisabled();
  await disconnected
    .getByRole("button", { exact: true, name: "Cancel" })
    .click();

  await integration.click();
  await expect(page.getByLabel("Shop domain", { exact: true })).toHaveValue(
    shop
  );
  await page
    .getByLabel("Admin API access token")
    .fill(E2E_SHOPIFY_ACCESS_TOKEN);
  await page.getByRole("button", { name: "Connect store" }).click();
  await expect(integration).toBeChecked();

  const remove = row.getByRole("button", { name: "Delete Fake Store" });
  await remove.click();
  await expect(confirmation).toContainText(shopDomain);
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(integration).toBeChecked();
  await remove.click();
  await confirmation.getByRole("button", { name: "Delete store" }).click();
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
  const drawer = page.getByRole("dialog");
  const save = drawer.getByRole("button", { name: SAVE_CHANGES });
  const name = drawer.getByLabel("Store name", { exact: true });
  const version = drawer.getByRole("textbox", { name: "API version" });
  const webhook = drawer.getByLabel("Webhook secret", { exact: true });
  const token = drawer.getByLabel("Access token", { exact: true });
  await expect(save).toBeDisabled();
  await expect(webhook).toHaveAttribute("type", "password");
  await expect(token).toHaveAttribute("type", "password");
  await expect.poll(() => slides.jsonValue()).toContain("open");
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect.poll(() => slides.jsonValue()).toContain("close");
  await edit.click();
  await name.fill("EVISU staging");
  await webhook.fill("fixture-webhook-secret");
  await version.fill("2026-04");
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
  await expect(drawer).toHaveCount(0);
  await page.reload();
  await page
    .getByTestId(`store-${shopDomain}`)
    .getByRole("button", { name: "Edit EVISU staging" })
    .click();
  await expect(name).toHaveValue("EVISU staging");
  await expect(version).toHaveValue("2026-04");
  await expect(save).toBeDisabled();
  await expect(
    drawer.getByRole("heading", { exact: true, name: "Details" })
  ).toHaveCount(0);
  await expect(drawer.getByText("ES", { exact: true })).toHaveCount(0);
  const copyWebhook = drawer.getByRole("button", {
    name: "Copy webhook secret",
  });
  await expectInlineRow(webhook, copyWebhook);
  await expectInlineRow(
    token,
    drawer.getByRole("button", { name: "Copy access token" })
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
    page
      .locator("[data-sonner-toast]")
      .filter({ hasText: "Access token copied" })
  ).toHaveCount(0);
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

  const drawerDelete = drawer
    .locator("footer")
    .getByRole("button", { name: DELETE_FROM_DRAWER });
  await expect(drawerDelete).toBeInViewport();
  await name.fill("Draft before deletion");
  await drawerDelete.click();
  const confirmation = page.getByRole("alertdialog");
  await expect(confirmation).toContainText(shopDomain);
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(name).toHaveValue("Draft before deletion");
  await expect(save).toBeEnabled();
  await expect(
    drawer.getByRole("textbox", { name: "API version" })
  ).toHaveValue("2026-04");

  await drawerDelete.click();
  const pendingRequest = Promise.withResolvers<void>();
  await page.route(
    "**/api/shopify/stores/*/permanent",
    async (route) => {
      await pendingRequest.promise;
      await route.continue();
    },
    { times: 1 }
  );
  await confirmation.getByRole("button", { name: "Delete store" }).click();
  const toaster = page.locator("[data-sonner-toaster]");
  try {
    const loading = toaster.locator('[data-type="loading"]');
    await expect(loading).toBeVisible();
    await expect
      .poll(() =>
        loading.evaluate((element) => {
          // Toasts stack 20px from the bottom-right corner (16px on phones).
          const { bottom, right } = element.getBoundingClientRect();
          const gap = window.innerWidth - right;
          return (
            (Math.abs(gap - 20) <= 2 || Math.abs(gap - 16) <= 2) &&
            bottom <= window.innerHeight - 14 &&
            bottom > (window.innerHeight * 3) / 4
          );
        })
      )
      .toBe(true);
    await expect(toaster).toHaveAttribute("data-x-position", "right");
    await expect(toaster).toHaveAttribute("data-y-position", "bottom");
  } finally {
    pendingRequest.resolve();
  }
  await expect(
    toaster.getByText("Store deleted", { exact: true })
  ).toBeVisible();
  await expect(confirmation).toHaveCount(0);
  await expect(drawer).toHaveCount(0);
  await expect(page).toHaveURL(STORES_URL_PATTERN);
  await expect(page.getByTestId(`store-${shopDomain}`)).toHaveCount(0);
});

test("a manager can revert and discard a draft, then retry all changed settings after a failed save", async ({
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
  const version = drawer.getByRole("textbox", {
    exact: true,
    name: "API version",
  });
  const environment = drawer.getByLabel("Environment", { exact: true });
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
  await token.fill(E2E_SHOPIFY_ACCESS_TOKEN);
  await cancel.click();
  await expect(drawer).toHaveCount(0);
  await edit.click();
  await expect(domainInput).toHaveValue(domain);
  await expect(token).toHaveValue("");
  await expect(staging).toHaveAttribute("aria-selected", "false");
  await expect(save).toBeDisabled();

  const footerPosition = () =>
    save.evaluate((button) => button.getBoundingClientRect().bottom);
  await name.scrollIntoViewIfNeeded();
  const initialBottom = await footerPosition();
  await webhook.scrollIntoViewIfNeeded();
  const deleteButton = drawer
    .locator("footer")
    .getByRole("button", { name: DELETE_FROM_DRAWER });
  await expect(deleteButton).toBeInViewport();
  expect(
    await deleteButton.evaluate((button) => button.getBoundingClientRect().top)
  ).toBeGreaterThan(initialBottom);
  expect(await footerPosition()).toBeCloseTo(initialBottom, 1);

  await name.fill("Updated credentials");
  await staging.click();
  await domainInput.fill(updatedDomain);
  await token.fill("invalid-fixture-token");
  await webhook.fill("pending-fixture-webhook");
  await version.fill("2026-04");
  await save.click();
  await expect(
    page.locator('[data-sonner-toast][data-type="error"]')
  ).toBeVisible();
  await expect(save).toBeEnabled();
  await expect(name).toHaveValue("Updated credentials");
  await expect(domainInput).toHaveValue(updatedDomain);
  await expect(token).toHaveValue("invalid-fixture-token");
  await expect(webhook).toHaveValue("pending-fixture-webhook");
  await expect(version).toHaveValue("2026-04");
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
  await expect(version).toHaveValue("2026-04");
  await expect(staging).toHaveAttribute("aria-selected", "true");
  await expect(
    drawer.getByRole("button", { name: "Copy webhook secret" })
  ).toBeVisible();
  await expect(save).toBeDisabled();
});
