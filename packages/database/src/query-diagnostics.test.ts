import { expect, it, vi } from "vitest";
import { queryLabels, sampleLoopDelay } from "./query-diagnostics";

it("keeps slow query labels limited to known operations and schema models", () => {
  const models = new Map([["user", "User"]]);
  expect(
    queryLabels('SELECT "email" FROM "public"."user" WHERE id = $1', models)
  ).toEqual({ operation: "SELECT", model: "User" });
  expect(queryLabels('UPDATE "user" SET name = $1', models)).toEqual({
    operation: "UPDATE",
    model: "User",
  });
  expect(queryLabels('SELECT * FROM "sensitive_identifier"', models)).toEqual({
    operation: "SELECT",
    model: undefined,
  });
  expect(queryLabels("secret input", models)).toEqual({
    operation: "OTHER",
    model: undefined,
  });
});

it("recognizes a delayed event loop even before the timer runs", () => {
  vi.useFakeTimers();
  try {
    const delay = sampleLoopDelay();
    expect(delay()).toBe(0);
    vi.spyOn(performance, "now").mockReturnValue(650);
    expect(delay()).toBe(550);
  } finally {
    vi.restoreAllMocks();
    vi.useRealTimers();
  }
});
