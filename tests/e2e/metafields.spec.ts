import { expect, type Page, test } from "@playwright/test";
import { E2E_SHOPIFY_ACCESS_TOKEN } from "./support/fake-shopify";
import {
  connectStoreWithToken,
  createOrganization,
  createTestSuffix,
  signUp,
} from "./support/user-flows";

const FAKE_SHOPIFY_URL = `http://127.0.0.1:${process.env.FAKE_SHOPIFY_PORT ?? "3999"}`;
const NOT_DIGIT = /\D/g;
const USE_STORE = /^Use /;
const PRODUCT_RESOURCE = /resource=product/;
const COLLECTION_RESOURCE = /resource=collection/;
const CUSTOMER_RESOURCE = /resource=customer/;
const FLASHING = /wz-flash/;
const CUSTOMERS_LINK = /^Customers/;

/** Pretends some products already hold a value for a definition. */
const seedValues = async (namespace: string, key: string, count: number) => {
  const response = await fetch(
    `${FAKE_SHOPIFY_URL}/__control/metafield-values`,
    {
      body: JSON.stringify([{ count, key, namespace, ownerType: "PRODUCT" }]),
      method: "POST",
    }
  );
  expect(response.ok).toBe(true);
};

const fillRow = async (
  page: Page,
  row: number,
  name: string,
  identifier: string
) => {
  const drawer = page.getByRole("dialog", {
    name: "Create products definitions",
  });
  await drawer.getByLabel(`Row ${row} name`, { exact: true }).fill(name);
  await drawer
    .getByLabel(`Row ${row} namespace and key`, { exact: true })
    .fill(identifier);
};

test("a merchant manages product metafield definitions across stores", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name === "mobile",
    "Walks the desktop table's row actions; phones list definitions as cards."
  );
  const suffix = createTestSuffix(testInfo);
  // Every store on the fake server shares its definitions, so keys are unique per run.
  const namespace = `e2e_${suffix.replace(NOT_DIGIT, "")}`;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));

  await signUp({
    email: `metafields-${suffix}@example.com`,
    name: "Metafield Merchant",
    page,
  });
  await createOrganization({ name: `Metafield Studio ${suffix}`, page });
  for (const shop of ["source", "target"]) {
    await connectStoreWithToken({
      accessToken: E2E_SHOPIFY_ACCESS_TOKEN,
      page,
      shopDomain: `mf-${shop}-${suffix}.myshopify.com`.toLowerCase(),
    });
  }

  // Without a store in the link, the page asks for one.
  await page.goto("/shopify/metafields");
  await expect(
    page.getByRole("heading", { name: "Choose a store" })
  ).toBeVisible();
  await page.getByRole("button", { name: USE_STORE }).click();
  await expect(page).toHaveURL(PRODUCT_RESOURCE);
  await expect(
    page.getByRole("heading", { level: 1, name: "Products definitions" })
  ).toBeVisible();

  // Batch create: three rows succeed, the reserved namespace fails on its own.
  // The header action is always present. Empty stores also show it in the empty state.
  await page
    .getByRole("button", { name: "Create definitions" })
    .first()
    .click();
  const create = page.getByRole("dialog", {
    name: "Create products definitions",
  });
  await create.getByRole("button", { name: "Add row" }).click();
  await create.getByRole("button", { name: "Add row" }).click();
  await fillRow(page, 1, "Fabric", `${namespace}.fabric`);
  await fillRow(page, 2, "Care", `${namespace}.care`);
  await fillRow(page, 3, "Size", `${namespace}.size`);
  await fillRow(page, 4, "Reserved", "shopify.reserved");
  await create.getByRole("button", { name: "Create 4 definitions" }).click();
  await expect(create.getByRole("alert").first()).toContainText(
    "3 definitions were created. 1 couldn't be created"
  );
  await expect(create.getByLabel("Row 1 namespace and key")).toHaveValue(
    "shopify.reserved"
  );
  await expect(create).toContainText("reserved");
  await create.getByRole("button", { name: "Cancel" }).click();
  await expect(create).toHaveCount(0);

  const row = (key: string) =>
    page.getByTestId(`definition-${namespace}.${key}`);
  for (const key of ["fabric", "care", "size"]) {
    await expect(row(key)).toBeVisible();
  }

  // Search narrows the table.
  const search = page.getByLabel("Search definitions");
  await search.fill(`${namespace}.fab`);
  await expect(row("care")).toHaveCount(0);
  await expect(row("fabric")).toBeVisible();
  await search.fill(namespace);

  // Editing renames the definition and lights its row.
  await row("fabric").getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit Fabric" });
  await edit.getByLabel("Name", { exact: true }).fill("Material");
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expect(edit).toHaveCount(0);
  await expect(row("fabric")).toContainText("Material");
  await expect(row("fabric")).toHaveClass(FLASHING);

  // Deleting one definition offers to keep its values.
  await seedValues(namespace, "fabric", 3);
  await seedValues(namespace, "care", 2);
  await page.getByRole("button", { name: "Refresh definitions" }).click();
  await expect(row("fabric")).toContainText("3");
  await row("fabric").getByRole("button", { name: "Delete" }).click();
  await expect(row("fabric").getByRole("alert")).toContainText(
    "3 products have a value"
  );
  await row("fabric")
    .getByRole("button", { name: "Delete definition only" })
    .click();
  await expect(
    page.getByText(`${namespace}.fabric deleted`, { exact: true })
  ).toBeVisible();
  await expect(row("fabric")).toHaveCount(0);

  // Copying to a store that already has the definition skips it.
  await page.getByLabel(`Select ${namespace}.care`).click();
  await page.getByRole("button", { name: "Copy to store" }).click();
  const copy = page.getByRole("dialog", {
    name: "Copy definitions to another store",
  });
  // The radio is visually hidden; its card is what people click.
  await copy
    .locator("label", { has: page.getByRole("radio") })
    .first()
    .click();
  await expect(copy.getByRole("radio").first()).toBeChecked();
  await expect(copy).toContainText("Already exists · skipped");
  await copy.getByRole("button", { name: "Cancel" }).click();
  await expect(copy).toHaveCount(0);

  // Bulk delete from the dock, values included.
  await page.getByLabel("Select all visible definitions").click();
  await page.getByRole("button", { name: "Delete selected" }).click();
  const confirm = page.getByRole("alertdialog", {
    name: "Delete 2 definitions?",
  });
  await expect(
    confirm.getByRole("button", { name: "Definitions only" })
  ).toBeVisible();
  await confirm.getByRole("button", { name: "Delete with values" }).click();
  await expect(
    page.getByText("2 definitions deleted", { exact: true })
  ).toBeVisible();
  await expect(row("care")).toHaveCount(0);
  await expect(row("size")).toHaveCount(0);

  // The breadcrumb and the sidebar both switch the resource.
  await page
    .getByRole("button", { name: "Switch resource, current Products" })
    .click();
  await page.getByRole("option", { name: "Collections" }).click();
  await expect(page).toHaveURL(COLLECTION_RESOURCE);
  await expect(
    page.getByRole("heading", { level: 1, name: "Collections definitions" })
  ).toBeVisible();
  await page
    .getByRole("complementary")
    .getByRole("link", { name: CUSTOMERS_LINK })
    .click();
  await expect(page).toHaveURL(CUSTOMER_RESOURCE);
  await expect(
    page.getByRole("heading", { level: 1, name: "Customers definitions" })
  ).toBeVisible();

  expect(errors).toEqual([]);
});

test("on a phone a definition is edited and deleted from its card's drawer", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "mobile",
    "Phones list definitions as cards; the table has its own row actions."
  );
  const suffix = createTestSuffix(testInfo);
  const namespace = `e2e_${suffix.replace(NOT_DIGIT, "")}`;
  await signUp({
    email: `metafields-phone-${suffix}@example.com`,
    name: "Metafield Phone",
    page,
  });
  await createOrganization({ name: `Metafield Phone ${suffix}`, page });
  await connectStoreWithToken({
    accessToken: E2E_SHOPIFY_ACCESS_TOKEN,
    page,
    shopDomain: `mf-phone-${suffix}.myshopify.com`.toLowerCase(),
  });
  await page.goto("/shopify/metafields");
  await page.getByRole("button", { name: USE_STORE }).click();
  await expect(page).toHaveURL(PRODUCT_RESOURCE);

  await page
    .getByRole("button", { name: "Create definitions" })
    .first()
    .click();
  await fillRow(page, 1, "Fabric", `${namespace}.fabric`);
  await page
    .getByRole("dialog", { name: "Create products definitions" })
    .getByRole("button", { exact: true, name: "Create definition" })
    .click();
  const card = page.getByTestId(`definition-${namespace}.fabric`);
  await expect(card).toBeVisible();
  await seedValues(namespace, "fabric", 2);
  await page.getByRole("button", { name: "Refresh definitions" }).click();
  await expect(card).toContainText("2 values");

  await card.getByRole("button", { name: "Edit Fabric" }).click();
  const edit = page.getByRole("dialog", { name: "Edit Fabric" });
  await edit.getByRole("button", { exact: true, name: "Delete" }).click();
  await expect(edit.getByRole("alert")).toContainText(
    "2 products have a value"
  );
  await edit.getByRole("button", { name: "Keep" }).click();
  await expect(edit.getByRole("alert")).toHaveCount(0);
  await edit.getByRole("button", { exact: true, name: "Delete" }).click();
  await edit.getByRole("button", { name: "Delete with values" }).click();
  await expect(edit).toHaveCount(0);
  await expect(
    page.getByText(`${namespace}.fabric deleted`, { exact: true })
  ).toBeVisible();
  await expect(card).toHaveCount(0);
});
