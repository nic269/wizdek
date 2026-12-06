import { expect, type Page, test } from "@playwright/test";
import { E2E_SHOPIFY_ACCESS_TOKEN } from "./support/fake-shopify";
import { pickOption } from "./support/select";
import {
  connectStoreWithToken,
  createOrganization,
  createTestSuffix,
  signUp,
} from "./support/user-flows";

const HTTP_OK = /HTTP\s*200/;
const ONE_GRAPHQL_ERROR = /GraphQL errors\s*1/;
const NO_GRAPHQL_ERRORS = /GraphQL errors\s*0/;
const RUN_BUTTON = /^Run/;
const SHOP_CURRENCY = /Shop currency/;
const STORE_CURRENCY = /Store currency/;
const CONSOLE_URL = /\/graphql$/;
const RUN_ON_PROD = /^Run on PROD/;

const queryEditor = (page: Page) =>
  page
    .getByRole("region", { name: "Query editor" })
    .locator(".view-lines")
    .first();

test("a developer explores, runs and saves a query in the console", async ({
  page,
}, testInfo) => {
  // The console is a desktop editor: at phone width the panels leave no room.
  test.skip(
    testInfo.project.name === "mobile",
    "The console is a desktop tool."
  );
  const suffix = createTestSuffix(testInfo);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));

  await signUp({
    email: `console-${suffix}@example.com`,
    name: "Console Developer",
    page,
  });
  await createOrganization({ name: `Console Studio ${suffix}`, page });
  await connectStoreWithToken({
    accessToken: E2E_SHOPIFY_ACCESS_TOKEN,
    page,
    shopDomain: `console-${suffix}.myshopify.com`.toLowerCase(),
  });

  await page.goto("/graphql");
  const tools = page.getByRole("toolbar", { name: "Query tools" });
  await expect(tools).toBeVisible({ timeout: 60_000 });
  await expect(queryEditor(page)).toContainText("ShopName");
  await expect(
    page.getByRole("button", { name: "Store, Fake Store" })
  ).toBeVisible();
  await expect(page.getByLabel("API version")).toContainText("2026-07");

  // The Explorer opens by default; ticking a field rewrites the query.
  const explorer = page.getByRole("region", { name: "Explorer" });
  await expect(
    explorer.getByRole("button", { name: "orders" }).first()
  ).toBeVisible();
  await expect(queryEditor(page)).not.toContainText("currencyCode");
  await explorer.getByRole("checkbox", { name: "currencyCode" }).click();
  await expect(queryEditor(page)).toContainText("currencyCode");
  await expect(
    explorer.getByRole("checkbox", { name: "currencyCode" })
  ).toBeChecked();

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await tools.getByRole("button", { name: "Copy query" }).click();
  await expect(
    page.evaluate(() => navigator.clipboard.readText())
  ).resolves.toContain("currencyCode");

  // The variables pane opens and closes as often as needed.
  const variablesPane = page.getByTestId("variables-pane");
  const variablesButton = tools.getByRole("button", { name: "Variables" });
  for (const open of [false, true, false, true]) {
    await variablesButton.click();
    await expect(variablesButton).toHaveAttribute("aria-pressed", String(open));
    await expect(variablesPane).toHaveAttribute("aria-hidden", String(!open));
  }

  // Running the query shows Shopify's response and the run's numbers.
  const response = page.getByRole("region", { name: "Response" });
  const statusBar = page.getByTestId("response-status-bar");
  await tools.getByRole("button", { name: RUN_BUTTON }).click();
  await expect(response).toContainText("Fake Store");
  await expect(statusBar).toContainText(HTTP_OK);
  await expect(statusBar).toContainText(NO_GRAPHQL_ERRORS);
  await expect(statusBar).toContainText("3 req");
  const notifications = page.locator("[data-sonner-toaster]");
  await expect(notifications.getByText("Query completed")).toHaveCount(0);

  // A field Shopify no longer serves comes back as a GraphQL error.
  await page.route(
    "**/api/shopify/stores/*/graphql",
    (route) =>
      route.continue({
        postData: JSON.stringify({
          ...route.request().postDataJSON(),
          operationName: "SchemaError",
          query: "query SchemaError { missingFixtureField }",
        }),
      }),
    { times: 1 }
  );
  await tools.getByRole("button", { name: RUN_BUTTON }).click();
  await expect(tools.getByRole("button", { name: "1 error" })).toBeVisible();
  await expect(response).toContainText("missingFixtureField");
  await expect(statusBar).toContainText(ONE_GRAPHQL_ERROR);

  // Detailed cost runs again with Shopify's per-field costs.
  await response.getByRole("switch", { name: "Detailed cost" }).click();
  await expect(response).toContainText("Run again to see what each field");
  await response.getByRole("button", { name: "Run again" }).click();
  await expect(response).toContainText("shop");
  await expect(response.getByText("Defined", { exact: true })).toBeVisible();
  await response.getByRole("switch", { name: "Detailed cost" }).click();

  // History keeps the run; Docs reads the schema.
  await tools.getByRole("button", { name: "History" }).click();
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByText("ShopName").first()).toBeVisible();
  await history
    .getByRole("button", { name: "Add to favorites" })
    .first()
    .click();
  await expect(
    history.getByRole("button", { name: "Remove from favorites" })
  ).toBeVisible();
  await tools.getByRole("button", { name: "Docs" }).click();
  const docs = page.getByRole("region", { name: "Docs" });
  await docs.getByLabel("Search the schema").fill("shop");
  await expect(
    docs.getByRole("button", { name: "shop" }).first()
  ).toBeVisible();
  await tools.getByRole("button", { name: "Explorer" }).click();

  // Before anything is saved, the sidebar says how to share a query.
  await expect(
    page
      .getByRole("complementary")
      .getByText(`Save a query to share it with Console Studio ${suffix}.`)
  ).toBeVisible();

  // Saving names the query for the organization; it lands under Mine.
  await tools.getByRole("button", { name: "Save query" }).click();
  await page.getByLabel("Name the current query").fill("Shop currency");
  await page.getByRole("button", { exact: true, name: "Save" }).click();
  const sidebar = page.getByRole("complementary");
  const savedLink = sidebar.getByRole("link", { name: SHOP_CURRENCY });
  await expect(savedLink).toBeVisible();
  await expect(savedLink).toHaveAttribute("aria-current", "page");
  // With the sidebar open, the new row is the confirmation.
  await expect(notifications.getByText("Query saved")).toHaveCount(0);

  // Switching the API version reloads the schema and keeps the open tab.
  const schemaReload = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      (request.postData() ?? "").includes("IntrospectionQuery") &&
      (request.postData() ?? "").includes("2026-04")
  );
  await pickOption(page.getByLabel("API version"), "2026-04");
  await schemaReload;
  await expect(queryEditor(page)).toContainText("currencyCode");

  // A reload restores the tab from browser storage.
  await page.reload();
  await expect(tools).toBeVisible({ timeout: 60_000 });
  await expect(queryEditor(page)).toContainText("currencyCode");

  // A new tab starts from the default; the saved query opens its own tab.
  const queryTabs = page
    .getByRole("tablist", { name: "Open queries" })
    .getByRole("tab");
  await page.getByRole("button", { name: "New tab" }).click();
  await expect(queryEditor(page)).not.toContainText("currencyCode");
  await page.getByRole("button", { name: "Close ShopName" }).first().click();
  await expect(queryTabs).toHaveCount(1);
  await expect(queryEditor(page)).not.toContainText("currencyCode");
  await sidebar.getByRole("link", { name: SHOP_CURRENCY }).click();
  await expect(queryTabs).toHaveCount(2);
  await expect(queryEditor(page)).toContainText("currencyCode");
  await expect(page).toHaveURL(CONSOLE_URL);

  // The author renames and deletes; Undo brings the query back.
  await savedLink.hover();
  await sidebar
    .getByRole("button", { name: "More actions for Shop currency" })
    .click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await sidebar.getByLabel("New name").fill("Store currency");
  await sidebar.getByRole("button", { name: "Rename" }).click();
  const renamed = sidebar.getByRole("link", { name: STORE_CURRENCY });
  await expect(renamed).toBeVisible();

  await renamed.hover();
  await sidebar
    .getByRole("button", { name: "More actions for Store currency" })
    .click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(notifications.getByText("Query deleted")).toBeVisible();
  await expect(renamed).toHaveCount(0);
  await notifications.getByRole("button", { name: "Undo" }).click();
  await expect(
    sidebar.getByRole("link", { name: STORE_CURRENCY })
  ).toBeVisible();

  // A mutation on a production store asks before it is sent.
  await page.getByRole("button", { name: "New tab" }).click();
  await queryEditor(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(
    'mutation AddTag { tagsAdd(id: "gid://shopify/Product/1", tags: ["e2e"]) { userErrors { message } } }'
  );
  await tools.getByRole("button", { name: RUN_ON_PROD }).click();
  const confirm = page.getByRole("alertdialog", {
    name: "Run mutation on production?",
  });
  await expect(confirm).toContainText("AddTag will write to Fake Store");
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(statusBar).toContainText("Not sent to Shopify");
  await expect(notifications.getByText("The query wasn't sent")).toHaveCount(0);

  expect(errors).toEqual([]);
});
