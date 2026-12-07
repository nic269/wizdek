import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  completeEmailVerification,
  createOrganization,
  createTestSuffix,
  DASHBOARD_URL_PATTERN,
  E2E_PASSWORD,
  openShellNavigation,
  signUp,
} from "./support/user-flows";

const CONNECTION_URL_PATTERN = /\/database\/(?!new$)[^/]+$/;
const DATABASE_URL_PATTERN = /\/database$/;
const INVITE_URL_PATTERN = /\/invite\//;
const VERIFY_EMAIL_URL_PATTERN = /\/verify-email\?/;
const NO_PERMISSION_PATTERN = /permission/i;
const SIGN_IN_URL_PATTERN = /\/sign-in/;
const ARCHIVE_NAME_PATTERN = /^E2E-source-.+\.dump$/;
const REACHABLE_PATTERN = /^Reachable · \d+ ms$/;
const DOWNLOAD_PATTERN = /^Download backup from /;
const DELETE_BACKUP_PATTERN = /^Delete backup from /;

/** The database the browser tests run against doubles as the one to back up. */
const databaseUrl = () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL must be set for the database browser test.");
  }
  return url;
};

test("signed-out visitors are sent to sign-in from the database page", async ({
  page,
}) => {
  await page.goto("/database");
  await expect(page).toHaveURL(SIGN_IN_URL_PATTERN);
});

test("an owner backs up a database, downloads it, and a member has no access", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const suffix = createTestSuffix(testInfo);
  const organizationName = `Database Studio ${suffix}`;
  const memberEmail = `database-member-${suffix}@example.com`;
  const url = databaseUrl();

  await signUp({
    email: `database-owner-${suffix}@example.com`,
    name: "Database Owner",
    page,
  });
  await createOrganization({ name: organizationName, page });

  await page.goto("/database");
  await expect(page.getByText("No database connections")).toBeVisible();

  await page.goto("/database/new");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name", { exact: true }).fill("E2E source");
  await sheet.getByLabel("Connection URL").fill(url);
  // A database on this machine has no SSL, so the switch turns itself off.
  await expect(
    sheet.getByRole("switch", { name: "Require SSL" })
  ).not.toBeChecked();
  await sheet.getByRole("button", { name: "Test connection" }).click();
  await expect(sheet.getByText("Connection works")).toBeVisible({
    timeout: 30_000,
  });
  await sheet.getByRole("button", { name: "Save connection" }).click();
  await expect(page).toHaveURL(CONNECTION_URL_PATTERN, { timeout: 30_000 });
  const connectionPath = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: "E2E source" })).toBeVisible();
  await expect(page.getByText(REACHABLE_PATTERN).first()).toBeVisible();

  await page.getByRole("button", { name: "Back up now" }).click();
  const row = page.locator('[data-testid^="database-backup-"]').first();
  await expect(row).toContainText("Completed", { timeout: 90_000 });

  // Checking a row brings up the selection dock.
  await row.getByRole("checkbox").check();
  const dock = page.getByRole("toolbar", { name: "Actions for the selection" });
  await expect(dock).toContainText("1 selected");
  await expect(
    dock.getByRole("button", { name: "Copy restore command" })
  ).toBeEnabled();
  await dock.getByRole("button", { name: "Clear selection" }).click();
  await expect(dock).toHaveCount(0);

  const downloadEvent = page.waitForEvent("download");
  await row.getByRole("link", { name: DOWNLOAD_PATTERN }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(ARCHIVE_NAME_PATTERN);
  const archive = await readFile(await download.path());
  // A PostgreSQL custom-format archive starts with this signature.
  expect(archive.subarray(0, 5).toString()).toBe("PGDMP");
  await expect(page.locator("body")).not.toContainText(url);

  // A member of the same organization sees neither the list nor the connection.
  await page.goto("/settings/members");
  await page.getByRole("textbox", { name: "Email address" }).fill(memberEmail);
  await page.getByRole("button", { name: "Send invite" }).click();
  const inviteLink = page.getByRole("link", { name: INVITE_URL_PATTERN });
  await expect(inviteLink).toBeVisible();
  const inviteUrl = await inviteLink.getAttribute("href");
  if (!inviteUrl) {
    throw new Error("Invitation URL was not returned.");
  }
  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  try {
    await memberPage.goto(inviteUrl);
    await memberPage.getByRole("link", { name: "Create account" }).click();
    await memberPage.getByPlaceholder("Full name").fill("Database Member");
    await memberPage.getByPlaceholder("you@example.com").fill(memberEmail);
    await memberPage.getByPlaceholder("Password").fill(E2E_PASSWORD);
    await memberPage.getByRole("button", { name: "Create account" }).click();
    await expect(memberPage).toHaveURL(VERIFY_EMAIL_URL_PATTERN);
    await completeEmailVerification({
      email: memberEmail,
      expectedUrl: INVITE_URL_PATTERN,
      page: memberPage,
    });
    await memberPage.getByRole("button", { name: "Accept invitation" }).click();
    await expect(memberPage).toHaveURL(DASHBOARD_URL_PATTERN);

    await memberPage.goto("/database");
    await expect(
      memberPage.getByText(NO_PERMISSION_PATTERN).first()
    ).toBeVisible();
    await expect(memberPage.getByText("E2E source")).toHaveCount(0);
    const detail = await memberPage.goto(connectionPath);
    expect(detail?.status()).toBe(404);
  } finally {
    await memberContext.close();
  }

  // The owner deletes the backup, then the connection.
  await page.goto(connectionPath);
  await row.getByRole("button", { name: DELETE_BACKUP_PATTERN }).click();
  await row.getByRole("button", { exact: true, name: "Delete?" }).click();
  await expect(page.getByText("No backups", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Edit connection" }).click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("button", { name: "Delete connection" }).click();
  await editor.getByRole("button", { exact: true, name: "Delete?" }).click();
  await expect(page).toHaveURL(DATABASE_URL_PATTERN);
  await expect(page.getByText("No database connections")).toBeVisible();
});

test("the sidebar's add button reopens the add-connection drawer after it was closed", async ({
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  await signUp({
    email: `database-add-${suffix}@example.com`,
    name: "Database Owner",
    page,
  });
  await createOrganization({ name: `Database add ${suffix}`, page });
  await page.goto("/database");
  const drawer = page.getByRole("dialog");
  for (const attempt of [1, 2]) {
    await openShellNavigation(page);
    const header = page.locator(".group\\/head:visible", {
      hasText: "Connections",
    });
    await header.hover();
    await header.getByRole("link", { name: "Add a connection" }).click();
    await expect(drawer, `attempt ${attempt}`).toBeVisible();
    await drawer.getByRole("button", { name: "Cancel" }).click();
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(DATABASE_URL_PATTERN);
  }
});
