import { describe, expect, it } from "vitest";
import { createLineTimes, lineTimesFrom } from "./line-times";

describe("line times", () => {
  it("notes a time when a line's first character arrives", () => {
    const times = createLineTimes();
    times.push("one\ntw", 1);
    times.push("o\n", 2);
    expect(times.take()).toEqual([1, 1]);
    times.push("three\n\nfive", 3);
    expect(times.take()).toEqual([3, 3, 3]);
    expect(times.take()).toEqual([]);
  });

  it("gives the times of the lines that begin in the tail", () => {
    const output = "one\ntwo\nthree\n";
    const times = [10, 20, 30];
    expect(lineTimesFrom(output, times, 0)).toEqual([10, 20, 30]);
    expect(lineTimesFrom(output, times, 4)).toEqual([20, 30]);
    // A tail that starts inside "two" leaves that line's time out.
    expect(lineTimesFrom(output, times, 5)).toEqual([30]);
    expect(lineTimesFrom(output, times, output.length)).toEqual([]);
  });

  it("leaves out times for output not stored yet", () => {
    expect(lineTimesFrom("one\ntw", [10, 20, 30], 0)).toEqual([10, 20]);
    expect(lineTimesFrom("", [10], 0)).toEqual([]);
    expect(lineTimesFrom("one", null, 0)).toEqual([]);
  });
});
