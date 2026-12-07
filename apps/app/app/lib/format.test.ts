import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatRelative,
  formatShortDate,
  formatTime,
  formatTimeWithSeconds,
  formatWhen,
} from "./format";

// Local times, so the checks hold in any time zone.
const at = new Date(2026, 11, 7, 16, 33, 7);
const now = new Date(2026, 11, 7, 18, 0, 0);

describe("date formats", () => {
  it("writes the day before the month and a 24-hour time", () => {
    expect(formatDate(at)).toBe("7 Dec 2026");
    expect(formatShortDate(at)).toBe("7 Dec");
    expect(formatTime(at)).toBe("16:33");
    expect(formatTime(new Date(2026, 11, 7, 9, 5))).toBe("09:05");
    expect(formatTimeWithSeconds(at)).toBe("16:33:07");
    expect(formatDateTime(at)).toBe("7 Dec 2026, 16:33");
  });

  it("names today and yesterday, then the date", () => {
    expect(formatWhen(at, now)).toBe("Today 16:33");
    expect(formatWhen(new Date(2026, 11, 6, 23, 40), now)).toBe(
      "Yesterday 23:40"
    );
    expect(formatWhen(new Date(2026, 9, 12, 16, 0), now)).toBe("12 Oct, 16:00");
    expect(formatRelative(at, now)).toBe("16:33");
    expect(formatRelative(new Date(2026, 9, 12), now)).toBe("12 Oct");
  });
});
