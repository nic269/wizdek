import { expect, test } from "@playwright/test";
import {
  createOrganization,
  createTestSuffix,
  signUp,
} from "./support/user-flows";

const BUILDER_URL = /\/flows\/[^/]+$/;

test("an owner creates, renames, archives and restores a flow", async ({
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));

  await signUp({
    email: `flows-${suffix}@example.com`,
    name: "Flow Owner",
    page,
  });
  await createOrganization({ name: `Flow Studio ${suffix}`, page });

  await page.goto("/flows");
  await expect(
    page.getByRole("heading", { level: 2, name: "No flows yet" })
  ).toBeVisible();
  await page.getByRole("button", { name: "Create your first flow" }).click();

  // An empty name is refused in place; a named flow lands as a draft.
  const nameField = page.getByLabel("Name for a new flow");
  await page.getByRole("button", { exact: true, name: "Create" }).click();
  await expect(nameField).toHaveAttribute("aria-invalid", "true");
  await nameField.fill("Tag VIP orders");
  await page.getByRole("button", { exact: true, name: "Create" }).click();

  const list = page.getByRole("region", { name: "Flows" });
  const row = list.locator("[data-testid^=flow-row-]").filter({
    hasText: "Tag VIP orders",
  });
  await expect(row).toBeVisible();
  await expect(row).toContainText("No trigger · 0 steps");
  await expect(row).toContainText("Draft");
  await expect(row).toContainText("No runs");
  await expect(row).toContainText("Flow Owner");
  const status = page.getByRole("tablist", { name: "Flow status" });
  await expect(status.getByRole("tab", { name: "Drafts" })).toContainText("1");

  // Rename in place.
  await row
    .getByRole("button", { name: "More actions for Tag VIP orders" })
    .click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Rename flow").fill("Tag big orders");
  await page.getByRole("button", { exact: true, name: "Rename" }).click();
  const renamed = list.locator("[data-testid^=flow-row-]").filter({
    hasText: "Tag big orders",
  });
  await expect(renamed).toBeVisible();

  // Archive, undo, archive again; the archived tab shows it.
  const notifications = page.locator("[data-sonner-toaster]");
  await renamed
    .getByRole("button", { name: "More actions for Tag big orders" })
    .click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(
    notifications.getByText("Tag big orders archived")
  ).toBeVisible();
  await expect(renamed).toHaveCount(0);
  await notifications.getByRole("button", { name: "Undo" }).click();
  await expect(renamed).toBeVisible();

  await renamed
    .getByRole("button", { name: "More actions for Tag big orders" })
    .click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(renamed).toHaveCount(0);
  await expect(list).toContainText("No flows in this view.");
  await status.getByRole("tab", { name: "Archived" }).click();
  await expect(renamed).toContainText("Archived");

  // Restoring brings it back as a draft; Show jumps to it.
  await renamed
    .getByRole("button", { name: "More actions for Tag big orders" })
    .click();
  await page.getByRole("menuitem", { name: "Restore" }).click();
  await expect(
    notifications.getByText("Tag big orders restored")
  ).toBeVisible();
  await notifications.getByRole("button", { name: "Show" }).click();
  await expect(status.getByRole("tab", { name: "Drafts" })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  await expect(renamed).toContainText("Draft");

  // The row opens the builder; Runs opens its runs.
  await renamed.getByRole("link", { name: "Tag big orders" }).click();
  await expect(page).toHaveURL(BUILDER_URL);

  expect(errors).toEqual([]);
});
