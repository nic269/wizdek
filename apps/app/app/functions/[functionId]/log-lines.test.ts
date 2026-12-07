import { describe, expect, it } from "vitest";
import { logLines } from "./log-lines";

describe("log lines", () => {
  it("pairs each line with the seconds since the run started", () => {
    const startedAt = new Date(10_000);
    expect(logLines("one\ntwo\n", [10_210, 11_000], startedAt)).toEqual([
      { elapsed: "0.21", text: "one", time: 10_210 },
      { elapsed: "1.00", text: "two", time: 11_000 },
    ]);
  });

  it("leaves lines without a kept time unmarked", () => {
    expect(logLines("one\ntwo", [10_000], new Date(10_000))).toEqual([
      { elapsed: "0.00", text: "one", time: 10_000 },
      { elapsed: null, text: "two", time: null },
    ]);
  });
});
