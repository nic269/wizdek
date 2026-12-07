import { expect, test } from "@playwright/test";
import {
  createOrganization,
  createTestSuffix,
  expectActiveOrganization,
  signUp,
} from "./support/user-flows";

const CONFIRM_LABEL = /to confirm$/;

test("owner renames the organization and can cancel a scheduled deletion", async ({
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  const organizationName = `Settings Studio ${suffix}`;
  const renamed = `Renamed Studio ${suffix}`;

  await signUp({
    email: `settings-owner-${suffix}@example.com`,
    name: "Settings Owner",
    page,
  });
  await createOrganization({ name: organizationName, page });

  await page.goto("/settings");
  const nameField = page.getByLabel("Organization name", { exact: true });
  await nameField.fill(renamed);
  await page.getByRole("button", { exact: true, name: "Save" }).click();
  await page.reload();
  await expectActiveOrganization(page, renamed);

  await page.getByRole("button", { name: "Delete organization…" }).click();
  const confirm = page.getByRole("button", {
    exact: true,
    name: "Delete organization",
  });
  await expect(confirm).toBeDisabled();
  const slug = await page.getByLabel(CONFIRM_LABEL).getAttribute("placeholder");
  if (!slug) {
    throw new Error("The confirmation field doesn't name the slug.");
  }
  await page.getByLabel(CONFIRM_LABEL).fill(slug);
  await confirm.click();
  const notice = page.getByRole("alert").filter({ hasText: "will be deleted" });
  await expect(notice).toBeVisible();

  await notice.getByRole("button", { name: "Cancel deletion" }).click();
  await expect(notice).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Delete organization…" })
  ).toBeVisible();
});

test("owner creates, edits and deletes a custom role, recorded in the audit log", async ({
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  const roleName = `Ops ${suffix}`.slice(0, 40);

  await signUp({
    email: `roles-owner-${suffix}@example.com`,
    name: "Roles Owner",
    page,
  });
  await createOrganization({ name: `Roles Studio ${suffix}`, page });

  await page.goto("/settings/access");
  await page.getByRole("button", { name: "Create role" }).click();
  const drawer = page.getByRole("dialog", { name: "Create role" });
  await drawer.getByLabel("Name", { exact: true }).fill(roleName);
  await drawer.getByRole("button", { name: "Create role" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText(roleName, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: `Edit ${roleName}` }).click();
  const editor = page.getByRole("dialog", { name: `Edit ${roleName}` });
  const runQueries = editor.getByRole("button", { name: "Run queries" });
  await runQueries.click();
  await expect(runQueries).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("button", { name: "Save role" }).click();
  await expect(editor).toHaveCount(0);

  await page.getByRole("button", { name: `Edit ${roleName}` }).click();
  await page
    .getByRole("dialog", { name: `Edit ${roleName}` })
    .getByRole("button", { name: `Delete ${roleName}` })
    .click();
  await expect(page.getByText(roleName, { exact: true })).toHaveCount(0);

  await page.getByRole("tab", { name: "Audit log" }).click();
  await page
    .getByRole("searchbox", { name: "Filter by member or target" })
    .fill(roleName.toUpperCase());
  for (const action of ["role.created", "role.updated", "role.deleted"]) {
    await expect(page.getByText(action, { exact: true })).toBeVisible();
  }
});
