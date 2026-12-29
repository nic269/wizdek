import { expect, it } from "vitest";
import { operationInterval, workflowInterval } from "../../lib/polling";

it("polls operations quickly only while execution is in progress", () => {
  for (const state of ["accepted", "running"]) {
    expect(operationInterval([{ state: "completed" }, { state }])).toBe(15_000);
  }
  expect(operationInterval([])).toBe(120_000);
  expect(
    operationInterval(
      ["completed", "unknown", "prepared", "failed"].map((state) => ({ state }))
    )
  ).toBe(120_000);
});

it("keeps discovery running slowly and respects the workflow refresh switch", () => {
  const active = [{ status: "COMPLETED" }, { status: "RUNNING" }];
  expect(workflowInterval(false, active)).toBe(false);
  expect(workflowInterval(true, active)).toBe(10_000);
  expect(workflowInterval(true, [{ status: "FAILED" }])).toBe(60_000);
  expect(workflowInterval(true, [])).toBe(60_000);
});
