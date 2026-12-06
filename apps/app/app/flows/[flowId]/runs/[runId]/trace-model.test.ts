import { describe, expect, it } from "vitest";
import { itemTitle, stepBars, stepNote } from "./trace-model";

const step = { status: "SUCCEEDED" };

describe("step notes", () => {
  it("says where a step's items went", () => {
    expect(
      stepNote({ counts: { SUCCEEDED: 1 }, emitted: { main: 6 }, step })
    ).toBe("1 in → 6 out");
    expect(
      stepNote({
        counts: { FAILED: 1, SUCCEEDED: 5 },
        emitted: { main: 5 },
        step,
      })
    ).toBe("5 succeeded · 1 failed");
    expect(
      stepNote({
        counts: { SUCCEEDED: 5 },
        emitted: { false: 2, true: 3 },
        step,
      })
    ).toBe("2 false · 3 true");
    expect(
      stepNote({ counts: { SUCCEEDED: 340 }, emitted: { main: 52 }, step })
    ).toBe("52 kept · 288 dropped");
    expect(stepNote({ counts: {}, emitted: {}, step: null })).toBe(
      "Skipped — no items arrived"
    );
  });

  it("splits a step's bar by outcome", () => {
    expect(
      stepBars({
        counts: { FAILED: 2, PENDING: 3, SUCCEEDED: 10 },
        emitted: { main: 6 },
        step,
      }).map(({ count, key }) => `${key}:${count}`)
    ).toEqual(["ok:6", "failed:2", "dropped:4", "waiting:3"]);
  });
});

describe("item titles", () => {
  it("never names an item by a generated id", () => {
    const output: unknown = null;
    expect(
      itemTitle({
        input: { file: "cmxbw208p00237tlw2go37k99" },
        itemKey: "0",
        output,
      })
    ).toBe("Run input");
    expect(
      itemTitle({ input: { $row: 4, total: 12 }, itemKey: "0.2", output })
    ).toBe("Row 4");
    expect(itemTitle({ input: { note: "VIP" }, itemKey: "0.1", output })).toBe(
      "VIP"
    );
    expect(itemTitle({ input: {}, itemKey: "0.1", output })).toBe("Item 0.1");
    expect(
      itemTitle({
        input: {},
        itemKey: "0.1",
        output: { order: { name: "#1001" } },
      })
    ).toBe("#1001");
  });
});
