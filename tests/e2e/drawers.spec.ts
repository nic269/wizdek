import { expect, test } from "@playwright/test";
import { observeDrawerSlides } from "./support/drawer-motion";
import {
  createOrganization,
  createTestSuffix,
  DASHBOARD_URL_PATTERN,
  signUp,
} from "./support/user-flows";

const SWITCHER_TILE_NAME = /or open your account$/;

test("drawers slide in and out on their opening edge", async ({
  page,
  isMobile,
}, testInfo) => {
  const suffix = createTestSuffix(testInfo);
  await signUp({
    email: `drawer-${suffix}@example.com`,
    name: "Drawer Owner",
    page,
  });
  await createOrganization({ name: `Drawers ${suffix}`, page });
  const drawers = [
    { dismiss: "Cancel", path: "/stores/apps", trigger: "Register app" },
    { dismiss: "Close", path: "/database", trigger: "Add connection" },
  ];
  for (const { path, trigger, dismiss } of drawers) {
    await page.goto(path);
    const slides = await observeDrawerSlides(page);
    await page
      .getByRole("button", { exact: true, name: trigger })
      .first()
      .click();
    await expect.poll(() => slides.jsonValue()).toContain("open");
    await page
      .getByRole("dialog")
      .getByRole("button", { exact: true, name: dismiss })
      .click();
    await expect.poll(() => slides.jsonValue()).toContain("close");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  if (isMobile) {
    // On phones the account sheet slides up from the bottom edge, and the
    // tab bar takes the place of the sidebar.
    const slides = await observeDrawerSlides(page);
    await page.getByRole("button", { name: SWITCHER_TILE_NAME }).click();
    await expect.poll(() => slides.jsonValue()).toContain("open");
    await page.keyboard.press("Escape");
    await expect.poll(() => slides.jsonValue()).toContain("close");
    await page
      .getByRole("navigation", { name: "Sections" })
      .getByRole("link", { exact: true, name: "Home" })
      .click();
    await expect(page).toHaveURL(DASHBOARD_URL_PATTERN);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/stores/apps");
  await page.getByRole("button", { exact: true, name: "Register app" }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toHaveCSS("transition-property", "none");
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
});
