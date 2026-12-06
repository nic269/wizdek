import { describe, expect, it } from "vitest";
import type { FlowListItem } from "../lib/queries";
import {
  flowState,
  flowStateLabel,
  lastRunLine,
  triggerLine,
  updatedLine,
} from "./flow-labels";

const flow = (overrides: Partial<FlowListItem> = {}): FlowListItem => ({
  activeStoreCount: 0,
  createdAt: "2026-12-01T00:00:00.000Z",
  currentVersionId: "v1",
  description: null,
  id: "flow-1",
  lastRun: null,
  name: "Tag VIP orders",
  organizationId: "org-1",
  status: "DRAFT",
  stepCount: 3,
  triggerConfig: null,
  triggerType: null,
  updatedAt: new Date().toISOString(),
  updatedByName: null,
  version: 1,
  ...overrides,
});

const run = (
  overrides: Partial<NonNullable<FlowListItem["lastRun"]>>
): NonNullable<FlowListItem["lastRun"]> => ({
  completedAt: null,
  createdAt: new Date().toISOString(),
  id: "run-1",
  itemCount: 0,
  itemCounts: {},
  number: 1,
  status: "SUCCEEDED",
  storeName: "Store",
  ...overrides,
});

describe("flow labels", () => {
  it("reads a flow as active only while a store runs it", () => {
    expect(flowState(flow())).toBe("DRAFT");
    expect(flowState(flow({ activeStoreCount: 2 }))).toBe("ACTIVE");
    expect(flowStateLabel(flow({ activeStoreCount: 1 }))).toBe(
      "Active on 1 store"
    );
    expect(flowState(flow({ activeStoreCount: 2, status: "ARCHIVED" }))).toBe(
      "ARCHIVED"
    );
  });

  it("describes the trigger with its settings", () => {
    expect(triggerLine(flow())).toBe("No trigger");
    expect(
      triggerLine(
        flow({
          triggerConfig: { topic: "ORDERS_CREATE" },
          triggerType: "trigger.webhook",
        })
      )
    ).toBe("Webhook · orders/create");
    expect(
      triggerLine(
        flow({ triggerConfig: { inputs: [] }, triggerType: "trigger.manual" })
      )
    ).toBe("Manual");
  });

  it("summarizes the last run", () => {
    expect(lastRunLine(flow()).text).toBe("No runs");
    expect(
      lastRunLine(
        flow({
          lastRun: run({
            itemCounts: { IN_PROGRESS: 2, PENDING: 6, SUCCEEDED: 12 },
            status: "RUNNING",
          }),
        })
      )
    ).toEqual({ pulse: true, text: "Running · 12 / 20 items", tone: "accent" });
    expect(
      lastRunLine(
        flow({
          lastRun: run({ itemCounts: { FAILED: 12 }, status: "FAILED" }),
        })
      ).text
    ).toBe("12 failed · just now");
  });

  it("names the last editor when there is one", () => {
    expect(updatedLine(flow({ updatedByName: "Anh" }))).toBe("Anh · just now");
    expect(updatedLine(flow())).toBe("just now");
  });
});
