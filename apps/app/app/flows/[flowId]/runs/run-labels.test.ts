import { describe, expect, it } from "vitest";
import {
  runItemsLine,
  runProgress,
  runStarter,
  runStatusLine,
} from "./run-labels";

describe("run labels", () => {
  it("reads a run's status the way the runs list says it", () => {
    const running = { IN_PROGRESS: 3, PENDING: 130, SUCCEEDED: 87 };
    expect(runStatusLine("RUNNING", running)).toBe("Running · 87 / 220");
    expect(runProgress(running)).toBe(40);
    expect(runStatusLine("FAILED", { FAILED: 12, SUCCEEDED: 328 })).toBe(
      "12 of 340 failed"
    );
    expect(runStatusLine("FAILED", {})).toBe("Failed");
    expect(runStatusLine("CANCELED", { SUCCEEDED: 61 })).toBe("Stopped");
    expect(runItemsLine({ SUCCEEDED: 118 })).toBe("118 / 118");
  });

  it("names whoever or whatever started the run", () => {
    expect(
      runStarter({
        startedByName: "Anh",
        triggerConfig: null,
        triggerType: "manual",
      })
    ).toBe("Anh");
    expect(
      runStarter({
        startedByName: null,
        triggerConfig: { topic: "ORDERS_CREATE" },
        triggerType: "webhook",
      })
    ).toBe("orders/create");
    expect(
      runStarter({
        startedByName: null,
        triggerConfig: null,
        triggerType: "schedule",
      })
    ).toBe("Schedule");
  });
});
