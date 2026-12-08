import { expect, type Page, test } from "@playwright/test";

const IP_LABEL = /^IP whitelist/;
const EXCEPTIONS_LABEL = /^API exceptions/;
const EMPTY_WARNING = /An empty whitelist/;
const SWITCHER_NAME = /^Switch OMS connection/;
const CURRENT_STAGING = /current Staging$/;
const PRODUCTION_OPTION = /^Production/;

const CRON_LOG_HREF = /profile=stage.*featureKey=scheduled-job/;

async function setup(page: Page, writable = true, hasApi = writable) {
  const actor = {
    email: "operator@example.test",
    id: "operator",
    name: "Operator",
  };
  const profiles = ["stage", "production"].map((id) => ({
    capabilities: ["read", "settings:write", "commands"],
    databaseLabel: `${id} database`,
    enabled: true,
    hasApi,
    id,
    name: id === "stage" ? "Staging" : "Production",
    revision: 1,
    safetyClass: id === "stage" ? "staging" : "production",
    writable,
  }));
  await page.route("**/api/identity", (route) =>
    route.fulfill({ json: { user: actor } })
  );
  await page.route("**/works/oms-management/api/profiles**", (route) =>
    route.fulfill({ json: { actor, profiles } })
  );
  await page.route("**/works/oms-management/api/operations**", (route) =>
    route.fulfill({ json: { operations: [] } })
  );
  await page.route("**/works/oms-management/api/site-config**", (route) =>
    route.fulfill({
      json: {
        data: {
          apps: [
            {
              apiVersion: "2026-04",
              availableStoreDomains: ["fixture.myshopify.com"],
              clientId: "fixture-client-id",
              hasClientSecret: true,
              id: "app-1",
              installLink: "https://example.test/install",
              name: "OMS custom app",
              scopes: ["read_orders"],
              status: "ACTIVE",
              updatedAt: "2026-11-14T00:00:00Z",
            },
          ],
          appsAvailable: true,
          cron: {
            configs: [
              {
                consecutiveFailures: 2,
                cronExpression: "*/5 * * * *",
                enabled: true,
                jobKey: "order-sync",
                updatedAt: "2026-11-14T00:00:00Z",
              },
            ],
            note: "Stored state",
            runs: [
              {
                errorMessage: "Fixture provider unavailable",
                jobKey: "order-sync",
                startedAt: "2026-11-14T00:00:00Z",
                status: "FAILED",
              },
            ],
            timeZone: "Asia/Hong_Kong",
          },
          maintenance: {
            value: { enabled: false, exceptions: ["/orders"] },
            version: "maintenance-v1",
          },
          settings: {
            shopifyApiVersion: "2026-04",
            shopifyRequiredScopes: "read_orders,write_orders",
            siteTimezone: "Asia/Hong_Kong",
          },
          settingsVersion: "settings-v1",
        },
        target: {
          profileId: new URL(route.request().url()).searchParams.get(
            "profileId"
          ),
          revision: 1,
        },
      },
    })
  );
  await page.goto("/works/oms-management/settings/site-config?profile=stage");
}

test("renders all Site config panels using only a database connection", async ({
  page,
}) => {
  await setup(page, false);
  await expect(
    page.getByText("Maintenance mode", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByText("General settings", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByLabel("Shopify API version", { exact: true })
  ).toHaveValue("2026-04");
  await expect(page.getByLabel("Site timezone", { exact: true })).toContainText(
    "Hong Kong"
  );
  await expect(
    page.getByRole("button", { name: "Edit OMS custom app" })
  ).toBeVisible();
  await expect(page.getByText("Fixture provider unavailable")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Run immediately" })
  ).toBeDisabled();
  await expect(
    page.getByRole("link", { name: "View Debug Logs" })
  ).toHaveAttribute("href", CRON_LOG_HREF);
});

test("keeps stored custom-app secrets absent and requires exact deletion confirmation", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Edit OMS custom app" }).click();
  const edit = page.getByRole("dialog", { name: "Edit custom app" });
  await expect(edit.getByLabel("Client secret", { exact: true })).toHaveValue(
    ""
  );
  await expect(
    edit.getByLabel("Client secret", { exact: true })
  ).toHaveAttribute("type", "password");
  await expect(edit.getByLabel("Available for stores")).toHaveValue(
    "fixture.myshopify.com"
  );
  await edit.getByRole("button", { exact: true, name: "Cancel" }).click();
  await page.getByRole("button", { name: "Delete OMS custom app" }).click();
  const deletion = page.getByRole("dialog", { name: "Delete custom app?" });
  const remove = deletion.getByRole("button", {
    exact: true,
    name: "Delete",
  });
  await expect(remove).toBeDisabled();
  await deletion.getByLabel("Confirm client ID").fill("wrong-client-id");
  await expect(remove).toBeDisabled();
  await deletion.getByLabel("Confirm client ID").fill("fixture-client-id");
  await expect(remove).toBeEnabled();
});

test("preserves a general-settings draft when environment switching is cancelled", async ({
  page,
}) => {
  await setup(page);
  await page
    .getByLabel("Shopify required scopes", { exact: true })
    .fill("read_orders,read_products");
  await expect(
    page.getByRole("button", {
      name: "Save or discard changes before refreshing",
    })
  ).toBeDisabled();
  page.once("dialog", (dialog) => dialog.dismiss());
  const switcher = page.getByRole("button", {
    name: SWITCHER_NAME,
  });
  await switcher.click();
  await page.getByRole("option", { name: PRODUCTION_OPTION }).click();
  await expect(switcher).toHaveAccessibleName(CURRENT_STAGING);
  await expect(
    page.getByLabel("Shopify required scopes", { exact: true })
  ).toHaveValue("read_orders,read_products");
});

test("allows direct database settings with no API while keeping execution disabled", async ({
  page,
}) => {
  await setup(page, true, false);
  await expect(
    page.getByRole("button", { name: "Save maintenance settings" })
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Edit OMS custom app" })
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { exact: true, name: "Stop" })
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Run immediately" })
  ).toBeDisabled();
  await page
    .getByLabel("Shopify required scopes", { exact: true })
    .fill("read_orders");
  await expect(
    page.getByRole("button", { exact: true, name: "Save settings" })
  ).toBeEnabled();
});

test("offers original imports without unused DHL document actions", async ({
  page,
}) => {
  await setup(page, true, false);
  await page.route("**/works/oms-management/api/bridge**", (route) =>
    route.fulfill({
      json: {
        data: { jobs: [], shopify: { apps: [], settings: [], stores: [] } },
      },
    })
  );
  await page.route("**/works/oms-management/api/accounts**", (route) =>
    route.fulfill({ json: { data: { rows: [] } } })
  );
  await page.goto(
    "/works/oms-management/settings/site-config/tools?profile=stage"
  );
  await expect(
    page.getByRole("region", { name: "Retrieve original import file" })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { exact: true, name: "Download original" })
  ).toBeVisible();
  await expect(
    page.getByLabel("Workflow run ID", { exact: true })
  ).toBeVisible();
  await expect(page.getByLabel("Document type", { exact: true })).toHaveCount(
    0
  );
  await expect(page.getByText("DHL waybill", { exact: true })).toHaveCount(0);
  await expect(
    page.getByText("Get shipment documents", { exact: true })
  ).toHaveCount(0);
});

test("edits IPs and exceptions together and keeps the draft after a conflict", async ({
  page,
}) => {
  const initial = {
    version: "a".repeat(64),
    ips: "192.0.2.1 # VPN",
    exceptions: "GET /status",
    applied: true,
  };
  let saves = 0;
  await page.route("**/api/access-policy**", (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({ json: initial });
    }
    const payload = route.request().postDataJSON();
    expect(payload).toEqual({
      profileId: "stage",
      revision: 1,
      version: initial.version,
      ips: "",
      exceptions: "POST /api/v1/example",
    });
    saves += 1;
    if (saves === 1) {
      initial.version = "c".repeat(64);
      return route.fulfill({
        status: 409,
        json: { error: { message: "The server policy changed." } },
      });
    }
    return route.fulfill({
      json: { ...payload, applied: true, version: "b".repeat(64) },
    });
  });
  await setup(page);
  const policy = page.getByRole("region", { name: "OMS access policy" });
  const ips = policy.getByRole("textbox", { name: IP_LABEL });
  const exceptions = policy.getByRole("textbox", { name: EXCEPTIONS_LABEL });
  await expect(ips).toHaveValue(initial.ips);
  await ips.fill("");
  await exceptions.fill("POST /api/v1/example");
  await expect(policy.getByText(EMPTY_WARNING)).toBeVisible();
  await policy.getByRole("button", { name: "Save and apply" }).click();
  await expect(policy.getByRole("alert")).toContainText(
    "server policy changed"
  );
  await expect(exceptions).toHaveValue("POST /api/v1/example");
  await policy
    .getByRole("button", { name: "Discard edits and reload" })
    .click();
  await expect(ips).toHaveValue(initial.ips);
  await ips.fill("");
  await exceptions.fill("POST /api/v1/example");
  await policy.getByRole("button", { name: "Save and apply" }).click();
  await expect(policy.getByRole("status")).toHaveText("Applied to Staging.");
});

test("reflows Tools cards into the shorter column and stacks them on mobile", async ({
  page,
}) => {
  await setup(page);
  await page.goto(
    "/works/oms-management/settings/site-config/tools?profile=stage"
  );
  const region = (name: string) =>
    page.getByRole("region", { name, exact: true });
  const credentials = region("Store credentials");
  const fraud = region("Review fraud risk");
  const document = region("Retrieve original import file");
  const history = region("Recent operations");
  const bounds = (card: typeof document) =>
    card.evaluate((node) => node.getBoundingClientRect().toJSON());

  for (const [short, tall] of [
    [credentials, fraud],
    [fraud, credentials],
  ] as const) {
    await short.evaluate((node) => node.style.removeProperty("min-height"));
    await tall.evaluate((node) =>
      node.style.setProperty("min-height", "800px")
    );
    await expect
      .poll(async () => {
        const [a, b, c, h] = await Promise.all(
          [short, tall, document, history].map(bounds)
        );
        return (
          a.x !== b.x &&
          c.x === a.x &&
          c.top === a.bottom + 16 &&
          h.top >= Math.max(c.bottom, b.bottom) &&
          h.width >= a.width + b.width
        );
      })
      .toBe(true);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => {
      const [a, b, c, h] = await Promise.all(
        [credentials, fraud, document, history].map(bounds)
      );
      return (
        a.x === b.x &&
        b.x === c.x &&
        c.width === h.width &&
        b.top >= a.bottom &&
        c.top >= b.bottom &&
        h.top >= c.bottom
      );
    })
    .toBe(true);
});
