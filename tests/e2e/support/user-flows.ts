import { readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";

const SWITCHER_NAME = /^Switch organization/;
/** The organization tile in the phone's top bar, which opens the account. */
const ACCOUNT_TILE_NAME = /or open your account$/;
export const DASHBOARD_URL_PATTERN = /\/dashboard$/;
export const E2E_PASSWORD = "Password123!";
export const ACCEPT_INVITATION_PATTERN = /^Accept and join /;
const VERIFICATION_SUBJECT_PREFIX = "Verify your ";
const VERIFICATION_URL_PATTERN = /\/verify-email\?/;
const WEB_URL_PATTERN = /https?:\/\/\S+/;
const outboxDirectory = resolve(
  "apps/api",
  process.env.MAIL_OUTBOX_DIR ?? ".data/mail"
);

const findVerificationUrl = async (email: string) => {
  let files: string[];
  try {
    files = await readdir(outboxDirectory);
  } catch {
    return null;
  }

  for (const file of files
    .filter((entry) => entry.endsWith(".json"))
    .toReversed()) {
    const message = JSON.parse(
      await readFile(resolve(outboxDirectory, file), "utf8")
    ) as { subject?: string; text?: string; to?: string };
    if (
      message.to !== email ||
      !message.subject?.startsWith(VERIFICATION_SUBJECT_PREFIX)
    ) {
      continue;
    }

    return message.text?.match(WEB_URL_PATTERN)?.[0] ?? null;
  }

  return null;
};

export const completeEmailVerification = async ({
  email,
  expectedUrl = DASHBOARD_URL_PATTERN,
  page,
}: {
  email: string;
  expectedUrl?: RegExp;
  page: Page;
}) => {
  let verificationUrl: string | null = null;
  await expect
    .poll(async () => {
      verificationUrl = await findVerificationUrl(email);
      return verificationUrl;
    })
    .not.toBeNull();

  if (!verificationUrl) {
    throw new Error(`Verification email was not written for ${email}.`);
  }

  await page.goto(verificationUrl);
  await expect(page).toHaveURL(expectedUrl, { timeout: 15_000 });
};

export const createTestSuffix = (testInfo: TestInfo) =>
  [
    testInfo.project.name,
    testInfo.parallelIndex,
    testInfo.retry,
    Date.now(),
  ].join("-");

/** Fills the sign-up form; the caller presses Create account. */
export const fillSignUpForm = async ({
  email,
  name,
  page,
}: {
  email: string;
  name: string;
  page: Page;
}) => {
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Work email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
};

/** Fills the sign-in form; the caller presses Sign in. */
export const fillSignInForm = async ({
  email,
  page,
}: {
  email: string;
  page: Page;
}) => {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
};

export const signUp = async ({
  email,
  name,
  page,
}: {
  email: string;
  name: string;
  page: Page;
}) => {
  await page.goto("/sign-up");
  await fillSignUpForm({ email, name, page });
  const [response] = await Promise.all([
    page.waitForResponse((candidate) =>
      candidate.url().includes("/api/auth/sign-up/email")
    ),
    page.getByRole("button", { name: "Create account" }).click(),
  ]);

  if (!response.ok()) {
    throw new Error(
      `Signup failed with ${response.status()}: ${await response.text()}`
    );
  }

  await expect(page).toHaveURL(VERIFICATION_URL_PATTERN, { timeout: 15_000 });
  await completeEmailVerification({ email, page });
};

/**
 * Opens the account: the account menu at the foot of the sidebar, or on
 * phones the sheet behind the organization tile in the top bar.
 */
export const openAccountMenu = async (page: Page, name: string) => {
  const menu = page.getByRole("button", { name: `Account menu, ${name}` });
  const tile = page.getByRole("button", { name: ACCOUNT_TILE_NAME });
  await expect(menu.or(tile).first()).toBeVisible({ timeout: 15_000 });
  await ((await tile.isVisible()) ? tile : menu).click();
};

/**
 * Checks which organization the switcher shows as active. On phones the
 * switcher is the organization tile in the top bar.
 */
export const expectActiveOrganization = async (page: Page, name: string) => {
  await expect(
    page.getByRole("button", { name: `Switch organization, current ${name}` })
  ).toBeVisible({ timeout: 15_000 });
};

/**
 * Creates an organization and makes it the active one: from the empty state
 * for someone without one, otherwise from the switcher's menu.
 */
export const createOrganization = async ({
  name,
  page,
}: {
  name: string;
  page: Page;
}) => {
  const firstName = page.getByLabel("Organization name", { exact: true });
  const switcher = page.getByRole("button", { name: SWITCHER_NAME });
  // The shell shows while the page learns whether an organization exists,
  // then gives way to the setup screen for someone without one.
  await expect(firstName.or(switcher).first()).toBeVisible({
    timeout: 15_000,
  });
  if (await firstName.isVisible()) {
    await firstName.fill(name);
    await page.getByRole("button", { name: "Create organization" }).click();
  } else {
    await switcher.click();
    await page.getByRole("menuitem", { name: "Create organization" }).click();
    await page.getByLabel("Organization name", { exact: true }).fill(name);
    await page.getByRole("button", { exact: true, name: "Create" }).click();
  }
  await expectActiveOrganization(page, name);
};

/**
 * Invites someone from the Members page and returns their invite link. Copy
 * link makes a fresh link and puts it on the clipboard.
 */
export const inviteMember = async ({
  email,
  page,
}: {
  email: string;
  page: Page;
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/settings/members");
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("button", { name: "Send invite" }).click();
  const copyLink = page.getByRole("button", {
    name: `Copy a new invite link for ${email}`,
  });
  await copyLink.click();
  await expect(copyLink).toContainText("Copied");
  return page.evaluate(() => navigator.clipboard.readText());
};

export const connectStoreWithToken = async ({
  accessToken,
  page,
  shopDomain,
}: {
  accessToken: string;
  page: Page;
  shopDomain: string;
}) => {
  // Old links to /stores/new open the connect drawer on the Stores page.
  await page.goto("/stores/new");
  const drawer = page.getByRole("dialog", { name: "Connect store" });
  await drawer.getByLabel("Shop domain", { exact: true }).fill(shopDomain);
  const advanced = drawer.getByRole("button", {
    name: "Advanced",
    exact: true,
  });
  await expect(advanced).toHaveAttribute("aria-expanded", "false");
  await advanced.click();
  await expect(advanced).toHaveAttribute("aria-expanded", "true");
  await drawer
    .getByRole("button", { name: "Use an existing Admin API token" })
    .click();
  await drawer.getByLabel("Admin API access token").fill(accessToken);
  await drawer.getByRole("button", { name: "Connect store" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByTestId(`store-${shopDomain}`)).toContainText(
    "Connected"
  );
};

/**
 * Picks an option of a shadcn Select. Its options open in a popup outside the
 * trigger's container, so they are looked up on the page.
 */
export const chooseOption = async (
  page: Page,
  trigger: Locator,
  option: string
) => {
  await trigger.click();
  await page.getByRole("option", { exact: true, name: option }).click();
};

/**
 * Creates a flow from the Flows list, as the board does: New flow, a name,
 * Create, then the new row opens the builder.
 */
export const createFlowFromList = async (page: Page, name: string) => {
  await page.goto("/flows");
  const flows = page.getByRole("main");
  const start = flows
    .getByRole("button", { name: "New flow" })
    .or(flows.getByRole("button", { name: "Create your first flow" }));
  await start.first().click();
  await page.getByLabel("Name for a new flow").fill(name);
  await page.getByRole("button", { exact: true, name: "Create" }).click();
  await page
    .getByRole("region", { name: "Flows" })
    .getByRole("link", { name })
    .click();
};

/**
 * Phones show row checkboxes only in select mode: start it with "Select".
 * Elsewhere the checkboxes are always there.
 */
export const startSelecting = async (page: Page, testInfo: TestInfo) => {
  if (testInfo.project.name === "mobile") {
    await page.getByRole("button", { exact: true, name: "Select" }).click();
  }
};

/** Checks every listed row: the header checkbox, or "Select all" on phones. */
export const selectAllRows = async (
  page: Page,
  testInfo: TestInfo,
  headerLabel: string
) => {
  if (testInfo.project.name === "mobile") {
    await startSelecting(page, testInfo);
    await page.getByRole("button", { exact: true, name: "Select all" }).click();
    return;
  }
  await page.getByRole("checkbox", { name: headerLabel }).click();
};
