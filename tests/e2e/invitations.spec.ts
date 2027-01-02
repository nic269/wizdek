import { expect, test } from "@playwright/test";
import {
  ACCEPT_INVITATION_PATTERN,
  completeEmailVerification,
  createOrganization,
  createTestSuffix,
  DASHBOARD_URL_PATTERN,
  expectActiveOrganization,
  fillSignUpForm,
  inviteMember,
  signUp,
} from "./support/user-flows";

const INVITE_URL_PATTERN = /\/invite\//;
const VERIFY_EMAIL_URL_PATTERN = /\/verify-email\?/;

test("owner can invite a member who signs up and accepts access", async ({
  browser,
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  const ownerEmail = `invite-owner-${suffix}@example.com`;
  const memberEmail = `invite-member-${suffix}@example.com`;
  const organizationName = `Invite Studio ${suffix}`;

  await signUp({ email: ownerEmail, name: "Invite Owner", page });
  await createOrganization({ name: organizationName, page });

  const inviteUrl = await inviteMember({ email: memberEmail, page });
  expect(inviteUrl).toMatch(INVITE_URL_PATTERN);

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  try {
    await memberPage.goto(inviteUrl);
    await expect(
      memberPage.getByRole("heading", {
        name: `Join ${organizationName} on Wizdek`,
      })
    ).toBeVisible();
    await memberPage.getByRole("link", { name: "Create account" }).click();
    await fillSignUpForm({
      email: memberEmail,
      name: "Invited Member",
      page: memberPage,
    });
    await memberPage.getByRole("button", { name: "Create account" }).click();
    await expect(memberPage).toHaveURL(VERIFY_EMAIL_URL_PATTERN);
    await completeEmailVerification({
      email: memberEmail,
      expectedUrl: INVITE_URL_PATTERN,
      page: memberPage,
    });
    await expect(memberPage).toHaveURL(INVITE_URL_PATTERN);

    await memberPage
      .getByRole("button", { name: ACCEPT_INVITATION_PATTERN })
      .click();
    await expect(memberPage).toHaveURL(DASHBOARD_URL_PATTERN);
    await expectActiveOrganization(memberPage, organizationName);

    await page.reload();
    const members = page.getByRole("region", { name: "Members", exact: true });
    const search = members.getByLabel("Find a member");
    const owner = members.getByText(ownerEmail, { exact: true });
    await expect(owner).toBeVisible();
    await search.fill(memberEmail.toUpperCase());
    await expect(
      page.getByText("Invited Member", { exact: true })
    ).toBeVisible();
    await expect(owner).toHaveCount(0);
    await search.fill("nobody-matches-this");
    await expect(
      members.getByText("No members match", { exact: false })
    ).toBeVisible();
    await search.clear();
    await expect(owner).toBeVisible();
    await expect(
      page.getByText("Invited Member", { exact: true })
    ).toBeVisible();

    // The used link now says so instead of offering to accept again.
    await memberPage.goto(inviteUrl);
    await expect(
      memberPage.getByRole("heading", {
        name: `You’ve already joined ${organizationName}`,
      })
    ).toBeVisible();
  } finally {
    await memberContext.close();
  }
});

test("someone without an organization joins from the setup screen", async ({
  browser,
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  const memberEmail = `setup-member-${suffix}@example.com`;
  const organizationName = `Setup Studio ${suffix}`;

  await signUp({
    email: `setup-owner-${suffix}@example.com`,
    name: "Setup Owner",
    page,
  });
  await createOrganization({ name: organizationName, page });
  await inviteMember({ email: memberEmail, page });

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  try {
    await signUp({
      email: memberEmail,
      name: "Setup Member",
      page: memberPage,
    });
    await expect(
      memberPage.getByRole("heading", { name: "Set up your organization" })
    ).toBeVisible();
    await memberPage
      .getByRole("button", { name: `Join ${organizationName}` })
      .click();
    await expectActiveOrganization(memberPage, organizationName);
  } finally {
    await memberContext.close();
  }
});

test("an invited person can decline, and the link then says so", async ({
  browser,
  page,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  const memberEmail = `decline-member-${suffix}@example.com`;
  const organizationName = `Decline Studio ${suffix}`;

  await signUp({
    email: `decline-owner-${suffix}@example.com`,
    name: "Decline Owner",
    page,
  });
  await createOrganization({ name: organizationName, page });
  const inviteUrl = await inviteMember({ email: memberEmail, page });

  const visitorContext = await browser.newContext();
  const visitorPage = await visitorContext.newPage();
  try {
    await visitorPage.goto(inviteUrl);
    await visitorPage
      .getByRole("button", { exact: true, name: "Decline" })
      .click();
    await expect(
      visitorPage.getByRole("heading", { name: "Invitation declined" })
    ).toBeVisible();
    await expect(
      visitorPage.getByText("We let Decline Owner know.")
    ).toBeVisible();

    await visitorPage.reload();
    await expect(
      visitorPage.getByRole("heading", { name: "You declined this invitation" })
    ).toBeVisible();
  } finally {
    await visitorContext.close();
  }
});
