import { expect, type Locator } from "@playwright/test";

/**
 * Picks an option of the shared Select: opens its trigger, then clicks the
 * option whose text starts with `label`. Options render in a portal, so
 * they are found on the page, not inside the trigger.
 */
export const pickOption = async (trigger: Locator, label: string | RegExp) => {
  await trigger.click();
  const option = trigger.page().getByRole("option", {
    name:
      typeof label === "string" ? new RegExp(`^${escapeRegExp(label)}`) : label,
  });
  await option.click();
  await expect(option).toBeHidden();
};

/** Lists the shared Select's option labels, then closes it again. */
export const optionLabels = async (trigger: Locator) => {
  await trigger.click();
  const options = trigger.page().getByRole("option");
  await expect(options.first()).toBeVisible();
  const labels = await options.allInnerTexts();
  await trigger.page().keyboard.press("Escape");
  return labels.map((label) => label.trim());
};

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
