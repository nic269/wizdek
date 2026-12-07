import { expect, type Page, type Route, test } from "@playwright/test";

const PRODUCTION_URL =
  /\/works\/oms-management\/debug-logs\?profile=production$/;
const STAGE_SETTINGS_URL =
  /\/works\/oms-management\/settings\/site-config\?profile=stage$/;
const NEW_FLAG = /[?&]new=1/;
const SWITCHER_NAME = /^Switch OMS connection/;
const CURRENT_STAGING = /current Staging$/;

const actor = {
  email: "operator@example.test",
  id: "operator-1",
  name: "OMS Operator",
};
const profiles = [
  {
    apiOrigin: "https://stage-api.example.test",
    capabilities: [
      "read",
      "profiles:edit",
      "settings:write",
      "commands",
      "secrets:reveal",
    ],
    databaseLabel: "Staging database",
    enabled: true,
    hasApi: true,
    id: "stage",
    name: "Staging",
    preset: "staging",
    revision: 4,
    safetyClass: "staging",
    updatedAt: "2026-11-14T00:00:00.000Z",
    writable: true,
  },
  {
    capabilities: [
      "read",
      "profiles:edit",
      "settings:write",
      "commands",
      "secrets:reveal",
    ],
    databaseLabel: "Production database",
    enabled: true,
    hasApi: true,
    id: "production",
    name: "Production",
    preset: "production",
    revision: 9,
    safetyClass: "production",
    updatedAt: "2026-11-14T00:00:00.000Z",
    writable: true,
  },
] as const;

const diagnosticsResponse = (
  profileId: "stage" | "production",
  resource = "logs"
) => ({
  data: {
    ...(resource === "log"
      ? {
          logs: [],
          nextSequence: null,
          run: {
            actor: null,
            createdAt: "2026-11-14T00:00:00.000Z",
            errorCount: 1,
            featureKey: "fixture",
            id: "shared-workflow-id",
            logCount: 1,
            module: "IMPORT_EXPORT",
            startedAt: "2026-11-14T00:00:00.000Z",
            status: "FAILED",
            summary: {},
            title: profileId === "stage" ? "STAGE DATA" : "PRODUCTION DATA",
            warningCount: 0,
            workflowKey: "fixture.run",
          },
        }
      : {}),
    ...(resource === "maintenance"
      ? {
          value: { enabled: false, exceptions: [] },
          version: "2026-11-14T00:00:00.000Z",
        }
      : {
          modules: ["IMPORT_EXPORT"],
          next: null,
          rows: [
            {
              actor: null,
              createdAt: "2026-11-14T00:00:00.000Z",
              errorCount: 1,
              featureKey: "fixture",
              id: "shared-workflow-id",
              logCount: 1,
              logs: [],
              module: "IMPORT_EXPORT",
              startedAt: "2026-11-14T00:00:00.000Z",
              status: "FAILED",
              title: profileId === "stage" ? "STAGE DATA" : "PRODUCTION DATA",
              warningCount: 0,
              workflowKey: "fixture.run",
            },
          ],
        }),
    ...(resource === "overview"
      ? {
          api: "not-configured",
          compatibility: {
            checkedAt: "2026-11-14T00:00:00.000Z",
            features: ["health", "logs"],
          },
          failures: {
            rows: [
              {
                id: "shared-workflow-id",
                status: "FAILED",
                title: profileId === "stage" ? "STAGE DATA" : "PRODUCTION DATA",
              },
            ],
          },
        }
      : {}),
    refreshedAt: "2026-11-14T00:00:00.000Z",
  },
  target: {
    profileId,
    revision: profileId === "stage" ? 4 : 9,
  },
});

const switcher = (page: Page) =>
  page.getByRole("button", { name: SWITCHER_NAME });

async function selectEnvironment(page: Page, name: "Production" | "Staging") {
  await switcher(page).click();
  await page.getByRole("option", { name: new RegExp(`^${name}`) }).click();
}

/** Answers a connection test the way the server does when both parts work. */
const testedConnection = {
  api: { ok: true },
  database: { host: "stage-db.example.test", name: "oms_staging", ok: true },
};

/** "Add connection" lives in the connection list once one is open. */
async function openAddConnection(page: Page) {
  await switcher(page).click();
  await page.getByRole("button", { name: "Add connection" }).click();
}

const fulfillJson = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    body: JSON.stringify(body),
    contentType: "application/json",
    status,
  });

async function mockApplication(
  page: Page,
  diagnostics?: (route: Route) => Promise<void>
) {
  await page.route("**/api/identity", (route) =>
    fulfillJson(route, { expiresAt: "2026-11-14T12:00:00.000Z", user: actor })
  );
  await page.route("**/works/oms-management/api/profiles**", (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.has("id")) {
      return fulfillJson(route, {
        accountIds: ["account-1"],
        api: {
          databaseIdentity: "database-1",
          deploymentId: "deployment-1",
          origin: "https://oms-api.example.test",
        },
        database: {
          host: "masked-stage-db",
          name: "oms",
          port: 5432,
          tls: true,
          user: "restricted",
        },
        globalDiagnostics: false,
        presetChanged: false,
      });
    }
    return fulfillJson(route, { actor, profiles });
  });
  await page.route(
    "**/works/oms-management/api/diagnostics**",
    async (route) => {
      if (diagnostics) {
        return diagnostics(route);
      }
      const profileId = new URL(route.request().url()).searchParams.get(
        "profileId"
      ) as "stage" | "production";
      const resource =
        new URL(route.request().url()).searchParams.get("resource") ?? "logs";
      await fulfillJson(route, diagnosticsResponse(profileId, resource));
    }
  );
  await page.route("**/works/oms-management/api/site-config**", (route) => {
    const profileId = new URL(route.request().url()).searchParams.get(
      "profileId"
    ) as "stage" | "production";
    return fulfillJson(route, {
      data: {
        apps: [],
        appsAvailable: true,
        cron: { configs: [], note: "Fixture cron state", runs: [] },
        maintenance: {
          value: { enabled: false, exceptions: [] },
          version: "2026-11-14T00:00:00.000Z",
        },
        settings: {
          shopifyApiVersion: "2026-01",
          shopifyRequiredScopes: "read_orders",
          siteTimezone: "Asia/Ho_Chi_Minh",
        },
        settingsVersion: "fixture-settings-version",
      },
      target: { profileId, revision: profileId === "stage" ? 4 : 9 },
    });
  });
  await page.route("**/works/oms-management/api/operations**", (route) =>
    fulfillJson(route, { operations: [] })
  );
  await page.route("**/works/oms-management/api/bridge**", (route) =>
    fulfillJson(route, { ok: true })
  );
}

test("adds a database-wide connection without an OMS account ID", async ({
  page,
}) => {
  await mockApplication(page);
  let submitted:
    | {
        action: string;
        data: { name: string; url: string; environment: string };
      }
    | undefined;
  await page.route("**/works/oms-management/api/profiles", (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback();
    }
    if (route.request().postDataJSON().action.startsWith("test-")) {
      return fulfillJson(route, testedConnection);
    }
    submitted = route.request().postDataJSON();
    return fulfillJson(route, { profile: profiles[0] });
  });
  await page.goto("/works/oms-management");
  await openAddConnection(page);
  await page.getByRole("dialog").getByText("Staging", { exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("OMS Staging");
  const url =
    "postgresql://operator:fixture-password@stage-db.example.test/oms_staging";
  await page.getByLabel("Database URL", { exact: true }).fill(url);
  await expect(page.getByLabel("OMS account IDs", { exact: true })).toHaveCount(
    0
  );
  await page.getByRole("button", { name: "Save connection" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(submitted).toEqual({
    action: "save-url",
    data: { environment: "staging", name: "OMS Staging", url },
  });
});

test("adds an API connection using only its URL and service token", async ({
  page,
}) => {
  await mockApplication(page);
  let submitted: { action: string; data: Record<string, unknown> } | undefined;
  await page.route("**/works/oms-management/api/profiles", (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback();
    }
    if (route.request().postDataJSON().action.startsWith("test-")) {
      return fulfillJson(route, testedConnection);
    }
    submitted = route.request().postDataJSON();
    return fulfillJson(route, { profile: profiles[0] });
  });
  await page.goto("/works/oms-management");
  await openAddConnection(page);
  await page.getByRole("dialog").getByText("Staging", { exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("OMS Staging");
  const url =
    "postgresql://operator:fixture-password@stage-db.example.test/oms_staging";
  await page.getByLabel("Database URL", { exact: true }).fill(url);
  await page
    .getByRole("button", { name: "Use https://stage-api.example.test" })
    .click();
  await expect(page.getByLabel("API URL", { exact: true })).toHaveValue(
    "https://stage-api.example.test"
  );
  const token = "fixture-service-token-".repeat(2);
  await page.getByLabel("Service token", { exact: true }).fill(token);
  await expect(page.getByLabel("Deployment ID", { exact: true })).toHaveCount(
    0
  );
  await expect(
    page.getByLabel("Database identity", { exact: true })
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Save connection" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(submitted).toEqual({
    action: "save-url",
    data: {
      api: { origin: "https://stage-api.example.test", token },
      environment: "staging",
      name: "OMS Staging",
      url,
    },
  });
});

test("checks the database and the API inline once each is filled in", async ({
  page,
}) => {
  await mockApplication(page);
  const tests: { api?: unknown; url: string }[] = [];
  await page.route("**/works/oms-management/api/profiles", (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback();
    }
    const { data } = route.request().postDataJSON();
    tests.push({ api: data.api, url: data.url });
    if (data.url.includes("wrong-host")) {
      return fulfillJson(route, {
        api: null,
        database: {
          message: "Database host was not found. Check the URL hostname.",
          ok: false,
        },
      });
    }
    return fulfillJson(route, testedConnection);
  });
  await page.goto("/works/oms-management");
  await openAddConnection(page);
  const dialog = page.getByRole("dialog");
  const url = dialog.getByLabel("Database URL", { exact: true });
  await url.fill("postgresql://operator:fixture@wrong-host.example.test/oms");
  await url.blur();
  await expect(
    dialog.getByText("Database host was not found. Check the URL hostname.")
  ).toBeVisible();

  await url.fill("postgresql://operator:fixture@stage-db.example.test/oms");
  await url.blur();
  await expect(dialog.getByText("Connected to oms_staging")).toBeVisible();
  // Leaving the field again without a change doesn't test it again.
  await url.focus();
  await url.blur();

  await dialog
    .getByLabel("API URL", { exact: true })
    .fill("https://stage-api.example.test");
  const token = dialog.getByLabel("Service token", { exact: true });
  await token.fill("fixture-service-token-".repeat(2));
  await token.blur();
  await expect(dialog.getByText("Reachable, uses this database")).toBeVisible();
  // Each part can also be checked on its own.
  await dialog.getByRole("button", { name: "Check the database" }).click();
  await expect(dialog.getByText("Connected to oms_staging")).toBeVisible();
  expect(tests.map((attempt) => Boolean(attempt.api))).toEqual([
    false,
    false,
    true,
    false,
  ]);
});

test("opens the add drawer from a ?new=1 link and drops the flag on close", async ({
  page,
}) => {
  await mockApplication(page);
  await page.goto("/works/oms-management?profile=stage&new=1");
  const drawer = page.getByRole("dialog", { name: "Add a connection" });
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: "Cancel" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page).not.toHaveURL(NEW_FLAG);
});

test("checks the database and the API separately", async ({ page }) => {
  await mockApplication(page);
  await page.route("**/works/oms-management/api/profiles", (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback();
    }
    return fulfillJson(route, testedConnection);
  });
  await page.goto("/works/oms-management");
  await openAddConnection(page);
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("API URL", { exact: true })
    .fill("https://stage-api.example.test");
  await dialog
    .getByLabel("Service token", { exact: true })
    .fill("fixture-service-token-".repeat(2));
  // Going from the URL field straight to a Check button checks only what
  // that button checks.
  await dialog
    .getByLabel("Database URL", { exact: true })
    .fill("postgresql://operator:fixture@stage-db.example.test/oms");
  await dialog.getByRole("button", { name: "Check the OMS API" }).click();
  await expect(dialog.getByText("Reachable, uses this database")).toBeVisible();
  // Checking the API leaves the database's status alone.
  await expect(dialog.getByText("Connected to oms_staging")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Check the database" }).click();
  await expect(dialog.getByText("Connected to oms_staging")).toBeVisible();
  await expect(dialog.getByText("Reachable, uses this database")).toBeVisible();
});

test("requires a token when an API URL is supplied", async ({ page }) => {
  await mockApplication(page);
  let saved = false;
  await page.route("**/works/oms-management/api/profiles", (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback();
    }
    if (route.request().postDataJSON().action.startsWith("test-")) {
      return fulfillJson(route, testedConnection);
    }
    saved = true;
    return fulfillJson(route, { profile: profiles[0] });
  });
  await page.goto("/works/oms-management");
  await openAddConnection(page);
  await page.getByRole("dialog").getByText("Staging", { exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("OMS Staging");
  await page
    .getByLabel("Database URL", { exact: true })
    .fill("postgresql://user:fixture@stage.example.test/oms");
  await page
    .getByLabel("API URL", { exact: true })
    .fill("https://stage-api.example.test");
  await page.getByRole("button", { name: "Save connection" }).click();
  await expect(
    page.getByText("Enter the service token for this API URL.")
  ).toBeVisible();
  expect(saved).toBe(false);
});

test("editing a legacy API connection keeps its token without manual IDs", async ({
  page,
}) => {
  await mockApplication(page);
  let submitted: { action: string; data: unknown } | undefined;
  await page.route("**/works/oms-management/api/profiles", (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback();
    }
    if (route.request().postDataJSON().action.startsWith("test-")) {
      return fulfillJson(route, testedConnection);
    }
    submitted = route.request().postDataJSON();
    return fulfillJson(route, { profile: profiles[0] });
  });
  await page.goto("/works/oms-management/settings/site-config?profile=stage");
  await page.getByRole("button", { name: "Connection settings" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit connection" });
  await expect(dialog.getByLabel("API URL", { exact: true })).toHaveValue(
    "https://oms-api.example.test"
  );
  await expect(dialog.getByLabel("Deployment ID", { exact: true })).toHaveCount(
    0
  );
  await expect(
    dialog.getByLabel("Database identity", { exact: true })
  ).toHaveCount(0);
  await expect(dialog.getByLabel("Service token")).toHaveValue("");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toHaveCount(0);
  // A blank URL and token keep the saved database and token.
  expect(submitted).toEqual({
    action: "save-edit",
    data: {
      api: { origin: "https://oms-api.example.test" },
      environment: "staging",
      name: expect.any(String),
      profileId: "stage",
      revision: expect.any(Number),
    },
  });
});

test("changing an API URL requires a replacement token", async ({ page }) => {
  await mockApplication(page);
  let saved = false;
  await page.route("**/works/oms-management/api/profiles", (route) => {
    if (route.request().method() !== "POST") {
      return route.fallback();
    }
    if (route.request().postDataJSON().action.startsWith("test-")) {
      return fulfillJson(route, testedConnection);
    }
    saved = true;
    return fulfillJson(route, { profile: profiles[0] });
  });
  await page.goto("/works/oms-management/settings/site-config?profile=stage");
  await page.getByRole("button", { name: "Connection settings" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit connection" });
  await dialog
    .getByLabel("API URL", { exact: true })
    .fill("https://another-api.example.test");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(
    dialog.getByText("Enter a new service token when changing the API URL.")
  ).toBeVisible();
  expect(saved).toBe(false);
});

test("selects an OMS account by name and email after connecting", async ({
  page,
}) => {
  await mockApplication(page);
  await page.route("**/works/oms-management/api/diagnostics**", (route) => {
    if (
      new URL(route.request().url()).searchParams.get("resource") !== "accounts"
    ) {
      return route.fallback();
    }
    return fulfillJson(route, {
      data: {
        rows: [
          {
            id: "account-1",
            name: "Evisu HK",
            users: [{ email: "operator@example.test", name: "Operator" }],
          },
        ],
      },
    });
  });
  await page.route("**/works/oms-management/api/bridge**", (route) =>
    fulfillJson(route, {
      data: { jobs: [], shopify: { apps: [], settings: [], stores: [] } },
    })
  );
  await page.goto(
    "/works/oms-management/settings/site-config/tools?profile=stage"
  );
  const fraud = page.getByRole("region", { name: "Review fraud risk" });
  await fraud.getByLabel("OMS account", { exact: true }).click();
  await page
    .getByRole("option", {
      exact: true,
      name: "Evisu HK · operator@example.test",
    })
    .click();
  await expect(fraud.getByLabel("OMS account", { exact: true })).toContainText(
    "Evisu HK"
  );
  await expect(
    page.getByRole("textbox", { name: "OMS account ID" })
  ).toHaveCount(0);
});

test("keeps same-ID data isolated while switching from staging to production", async ({
  page,
}) => {
  await mockApplication(page);
  await page.goto("/works/oms-management/debug-logs?profile=stage");

  await expect(
    page.getByRole("button", { exact: true, name: "Open workflow STAGE DATA" })
  ).toBeVisible();
  await selectEnvironment(page, "Production");

  await expect(page).toHaveURL(PRODUCTION_URL);
  await expect(
    page.getByRole("button", {
      exact: true,
      name: "Open workflow PRODUCTION DATA",
    })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { exact: true, name: "Open workflow STAGE DATA" })
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      exact: true,
      name: "Open workflow PRODUCTION DATA",
    })
  ).toHaveCount(1);
});

test("does not render a delayed staging read after switching to production", async ({
  page,
}) => {
  let releaseStaging: (() => void) | undefined;
  let markStagingFulfilled: (() => void) | undefined;
  const stagingRelease = new Promise<void>((resolve) => {
    releaseStaging = resolve;
  });
  const stagingFulfilled = new Promise<void>((resolve) => {
    markStagingFulfilled = resolve;
  });
  await mockApplication(page, async (route) => {
    const profileId = new URL(route.request().url()).searchParams.get(
      "profileId"
    ) as "stage" | "production";
    if (profileId === "stage") {
      await stagingRelease;
    }
    try {
      await fulfillJson(
        route,
        diagnosticsResponse(
          profileId,
          new URL(route.request().url()).searchParams.get("resource") ?? "logs"
        )
      );
    } finally {
      if (profileId === "stage") {
        markStagingFulfilled?.();
      }
    }
  });
  await page.goto("/works/oms-management/debug-logs?profile=stage");
  await expect(
    page.getByRole("status").filter({ hasText: "Loading Staging…" })
  ).toBeVisible();

  await selectEnvironment(page, "Production");
  await expect(
    page.getByRole("button", {
      exact: true,
      name: "Open workflow PRODUCTION DATA",
    })
  ).toBeVisible();
  releaseStaging?.();
  await stagingFulfilled;

  await expect(
    page.getByRole("button", { exact: true, name: "Open workflow STAGE DATA" })
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      exact: true,
      name: "Open workflow PRODUCTION DATA",
    })
  ).toBeVisible();
});

test("clears environment data when identity renewal returns 401", async ({
  page,
}) => {
  let identityExpired = false;
  await mockApplication(page);
  await page.unroute("**/api/identity");
  await page.route("**/api/identity", (route) => {
    if (!identityExpired) {
      return fulfillJson(route, {
        expiresAt: "2026-11-14T12:00:00.000Z",
        user: actor,
      });
    }
    return fulfillJson(route, { error: { message: "unauthorized" } }, 401);
  });
  await page.goto("/works/oms-management/debug-logs?profile=stage");
  await expect(
    page.getByRole("button", { exact: true, name: "Open workflow STAGE DATA" })
  ).toBeVisible();

  identityExpired = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));

  await expect(
    page.getByRole("heading", { name: "Sign in to continue" })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { exact: true, name: "Open workflow STAGE DATA" })
  ).toHaveCount(0);
});

test("marks a production connection explicitly", async ({ page }) => {
  await mockApplication(page);
  await page.goto("/works/oms-management/debug-logs?profile=production");

  await expect(
    page.getByText("Production environment", { exact: true })
  ).toBeVisible();
  await page.goto("/works/oms-management/debug-logs?profile=stage");
  await expect(
    page.getByText("Staging environment", { exact: true })
  ).toBeVisible();
});

test("opens profile editing with secret fields masked and empty", async ({
  page,
}) => {
  await mockApplication(page);
  await page.goto("/works/oms-management/settings/site-config?profile=stage");
  await page.getByRole("button", { name: "Connection settings" }).click();

  const dialog = page.getByRole("dialog", { name: "Edit connection" });
  const url = dialog.getByLabel("Database URL", { exact: true });
  await expect(url).toHaveAttribute("type", "password");
  await expect(url).toHaveValue("");
  await expect(url).toHaveAttribute(
    "placeholder",
    "Leave blank to keep the current database"
  );
  const serviceToken = dialog.getByLabel("Service token");
  await expect(serviceToken).toHaveAttribute("type", "password");
  await expect(serviceToken).toHaveValue("");
});

test("keeps unsaved editing state when an environment switch is cancelled", async ({
  page,
}) => {
  await mockApplication(page);
  await page.goto("/works/oms-management/settings/site-config?profile=stage");
  const paths = page.getByLabel("Page exceptions");
  await paths.fill("/unsaved-stage-path");
  page.once("dialog", (confirmation) => confirmation.dismiss());

  await selectEnvironment(page, "Production");

  await expect(page).toHaveURL(STAGE_SETTINGS_URL);
  await expect(switcher(page)).toHaveAccessibleName(CURRENT_STAGING);
  await expect(paths).toHaveValue("/unsaved-stage-path");
});

for (const viewport of [
  { height: 800, width: 1280 },
  { height: 844, width: 390 },
]) {
  test(`configures production writes and optional resources at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await mockApplication(page);
    const data = {
      controlPath: "/fixture/control.sqlite",
      hasEncryptionKey: false,
      storage: null as null | {
        bucket: string;
        prefix: string;
        region: string;
        endpoint: string;
        forcePathStyle: boolean;
        hasCredentials: boolean;
      },
      version: "a".repeat(64),
      writable: false,
    };
    await page.route("**/works/oms-management/api/settings**", (route) => {
      if (route.request().method() === "POST") {
        const { target, update } = route.request().postDataJSON();
        expect(target).toEqual({ profileId: "production", revision: 9 });
        if (update.section === "writes") {
          expect(update).toEqual({ enabled: true, section: "writes" });
          data.writable = true;
        } else if (update.section === "key") {
          expect(update.key).toBe("test-only-encryption-key");
          data.hasEncryptionKey = true;
        } else {
          expect(update.storage.credentials).toEqual({
            accessKeyId: "fixture-id",
            secretAccessKey: "fixture-access-secret",
          });
          data.storage = {
            bucket: update.storage.bucket,
            endpoint: "",
            forcePathStyle: false,
            hasCredentials: true,
            prefix: update.storage.prefix,
            region: update.storage.region,
          };
        }
      }
      return fulfillJson(route, data);
    });
    await page.goto("/works/oms-management/settings?profile=production");
    await expect(page.getByText("/fixture/control.sqlite")).toBeVisible();
    const card = (title: string) => page.getByRole("region", { name: title });
    const writes = card("Write access");
    await expect(
      writes.getByText("Production environment. Commands change live orders.")
    ).toBeVisible();
    const allow = writes.getByRole("switch", { name: "Allow writes" });
    await allow.click();
    await expect(allow).toBeChecked();

    const key = card("OMS data key");
    await key.getByRole("button", { name: "Add key" }).click();
    await key
      .getByLabel("Data key", { exact: true })
      .fill("test-only-encryption-key");
    await key.getByRole("button", { name: "Save" }).click();
    await expect(key.getByText("Stored", { exact: true })).toBeVisible();
    await key.getByRole("button", { name: "Replace" }).click();
    await expect(key.getByLabel("Replacement data key")).toHaveValue("");
    await key.getByRole("button", { name: "Cancel" }).click();

    const storage = card("Object storage");
    await storage.getByRole("button", { name: "Configure" }).click();
    await storage.getByLabel("Bucket", { exact: true }).fill("fixture-bucket");
    await storage.getByLabel("Key prefix").fill("test");
    await storage.getByLabel("Region").fill("fixture-region");
    await storage.getByLabel("Access key ID").fill("fixture-id");
    await storage.getByLabel("Secret access key").fill("fixture-access-secret");
    await storage.getByRole("button", { name: "Save" }).click();
    await expect(
      storage.getByText("fixture-bucket", { exact: true })
    ).toBeVisible();
    await expect(
      storage.getByText("•••••••• (stored)", { exact: true })
    ).toBeVisible();
    await storage.getByRole("button", { name: "Edit" }).click();
    await expect(storage.getByLabel("Secret access key")).toHaveValue("");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(viewport.width);
  });
}
