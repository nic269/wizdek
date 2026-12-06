import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { E2E_SHOPIFY_ACCESS_TOKEN } from "./support/fake-shopify";
import {
  connectStoreWithToken,
  createOrganization,
  createTestSuffix,
  signUp,
} from "./support/user-flows";

const FIXTURE = resolve("tests/fixtures/orders-sample.csv");
const FAKE_SHOPIFY_URL = `http://127.0.0.1:${process.env.FAKE_SHOPIFY_PORT ?? "3999"}`;
const RUN_ONE_STORE = /^Run on 1 (production )?store$/;
const RUN_URL_PATTERN = /\/flows\/[a-z0-9]+\/runs\/[a-z0-9]+$/;
const FAILED_FILTER = /^Failed/;
const SUCCEEDED_FILTER = /^Succeeded/;
const RUN_FINISHED_PATTERN = /Failed items|Succeeded|Failed/;
const SIDEBAR_FAILED_FLOW = /Tag high-value orders.*Failed/;
const CLEAR_STEP = /^Show items of every step/;
const ALL_FILTER = /^All/;
const FAILED_LINE = /^\d+ of \d+ failed$/;
const ORDER_NAMES = [
  "#E2E-1001",
  "#E2E-1002",
  "#E2E-1003",
  "#E2E-1004",
  "#E2E-1005",
];

const node = (
  id: string,
  type: string,
  config: Record<string, unknown>,
  x: number
) => ({
  config,
  id,
  name: id,
  position: { x, y: 0 },
  type,
});

const edge = (source: string, target: string, sourceHandle = "main") => ({
  id: `${source}-${sourceHandle}-${target}`,
  source,
  sourceHandle,
  target,
});

const CSV_FLOW = {
  edges: [
    edge("trigger", "parse"),
    edge("parse", "find"),
    edge("find", "check"),
    edge("check", "tag", "true"),
  ],
  nodes: [
    node(
      "trigger",
      "trigger.manual",
      { inputs: [{ key: "csvFile", label: "CSV file", type: "file" }] },
      0
    ),
    node("parse", "data.parseCsv", { file: "{{ $json.csvFile }}" }, 260),
    node(
      "find",
      "shopify.findOrder",
      { by: "name", value: "{{ $json.Order }}" },
      520
    ),
    node(
      "check",
      "logic.if",
      {
        conditions: [
          {
            left: "{{ $json.Total }}",
            operator: "gt",
            right: "1000",
            valueType: "number",
          },
        ],
      },
      780
    ),
    node(
      "tag",
      "shopify.addTags",
      { resourceId: "{{ $json.order.id }}", tags: ["high-value"] },
      1040
    ),
  ],
  schemaVersion: 1,
};

/** Creates the CSV tagging flow through the API the app itself uses. */
const seedFlow = async (page: Page, organizationName: string) => {
  const organizations = await page.request.get("/api/organizations");
  const organization = (
    (await organizations.json()) as { data: { id: string; name: string }[] }
  ).data.find(({ name }) => name === organizationName);
  const created = await page.request.post(
    `/api/organizations/${organization?.id}/flows`,
    { data: { name: "Tag high-value orders" } }
  );
  expect(created.status()).toBe(201);
  const flowId = ((await created.json()) as { data: { flow: { id: string } } })
    .data.flow.id;
  const saved = await page.request.post(`/api/flows/${flowId}/versions`, {
    data: { baseVersion: 1, definition: CSV_FLOW },
  });
  expect(saved.status()).toBe(201);
  return flowId;
};

// The run trace is the builder canvas, which is a desktop surface.
test.skip(({ isMobile }) => isMobile, "The flow builder is a desktop tool.");

test("a member runs the CSV flow and reads the failed row in the trace", async ({
  page,
  request,
}, testInfo) => {
  test.slow();
  const suffix = createTestSuffix(testInfo);
  const organizationName = `Run Studio ${suffix}`;
  const seeded = await request.post(`${FAKE_SHOPIFY_URL}/__control/orders`, {
    data: ORDER_NAMES.map((name) => ({
      id: `gid://shopify/Order/${name.slice(1)}`,
      name,
      tags: [],
      totalPrice: "0",
    })),
  });
  expect(seeded.ok()).toBe(true);

  await signUp({
    email: `flow-runner-${suffix}@example.com`,
    name: "Flow Runner",
    page,
  });
  await createOrganization({ name: organizationName, page });
  await connectStoreWithToken({
    accessToken: E2E_SHOPIFY_ACCESS_TOKEN,
    page,
    shopDomain: `run-${suffix}.myshopify.com`.toLowerCase(),
  });
  const flowId = await seedFlow(page, organizationName);

  await page.goto(`/flows/${flowId}`);
  await page.getByRole("button", { exact: true, name: "Run…" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Run Tag high-value orders",
  });
  await expect(dialog.getByLabel("Store to run against")).toContainText(
    "Fake Store"
  );
  await dialog.getByLabel("CSV file").setInputFiles(FIXTURE);
  // The CSV is read in the browser to say how many items the run may change.
  await expect(dialog).toContainText("6 rows · columns Order, Total");
  await dialog.getByRole("button", { name: RUN_ONE_STORE }).click();
  await page
    .locator("[data-sonner-toaster]")
    .getByRole("button", { name: "Open run" })
    .click();

  // The trace follows the run until it reaches a final status.
  // Starting the run waits on the server, which is slower on CI runners.
  await expect(page).toHaveURL(RUN_URL_PATTERN, { timeout: 15_000 });
  await expect(page.getByTestId("run-status")).toHaveText(
    RUN_FINISHED_PATTERN,
    {
      timeout: 60_000,
    }
  );
  await expect(page.getByTestId("run-status")).toHaveText("Failed items");
  // The sidebar learns the outcome from the trace, before its own refresh.
  await expect(
    page.getByRole("link", { name: SIDEBAR_FAILED_FLOW })
  ).toBeVisible({ timeout: 2000 });
  // The timeline lists each step with what it received and what happened.
  const steps = page.getByRole("list", { name: "Steps" }).getByRole("listitem");
  await expect(steps.nth(1)).toContainText("1 in → 6 out");
  await expect(steps.nth(2)).toContainText("5 succeeded · 1 failed");
  await expect(steps.nth(3)).toContainText("3 true");
  await expect(steps.nth(3)).toContainText("2 false");
  await expect(steps.nth(4)).toContainText("3 succeeded");

  // The failed row explains itself, and shows the row it came from.
  await steps.nth(2).getByRole("button").click();
  const items = page.getByTestId("run-items-panel");
  await items.getByRole("tab", { name: FAILED_FILTER }).click();
  await expect(items.getByRole("listitem")).toHaveCount(1);
  await items.getByRole("listitem").first().getByRole("button").click();
  await expect(items).toContainText('No order found for "#E2E-MISSING".');
  await items.getByRole("tab", { name: "Input" }).click();
  await expect(items).toContainText('"$row": 5');

  await items.getByRole("tab", { name: SUCCEEDED_FILTER }).click();
  await expect(items.getByRole("listitem")).toHaveCount(5);

  // The item a run starts with is named, never shown by its id.
  await items.getByRole("button", { name: CLEAR_STEP }).click();
  await items.getByRole("tab", { name: ALL_FILTER }).click();
  await expect(items.getByRole("listitem").first()).toContainText("Run input");

  // The same run on the canvas shows each step's items and failures.
  await page.getByRole("tab", { name: "On canvas" }).click();
  await expect(page.getByTestId("flow-node-find")).toContainText("6 items");
  await expect(page.getByTestId("flow-node-find")).toContainText("1");

  // The run is listed for the flow with its outcome.
  await page.goto(`/flows/${flowId}/runs`);
  const row = page
    .getByRole("region", { name: "Runs" })
    .getByRole("link")
    .filter({ hasText: "failed" });
  await expect(row).toContainText("Fake Store");
  await expect(row).toContainText("Flow Runner");
  await expect(row.getByTestId("run-status-line")).toHaveText(FAILED_LINE);
});
