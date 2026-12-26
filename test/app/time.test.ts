import { describe, expect, test } from "bun:test";
import { timeLeft } from "../../src/app/components/day-clock";
import { formatPt } from "../../src/app/lib/time";

describe("formatPt (R19)", () => {
  test("is plain ASCII with an ordinary space before AM or PM, whatever the ICU version", () => {
    const text = formatPt("2026-12-10T02:00:00Z");
    expect(text).toBe("Dec 9, 6:00 PM PT");
    expect(/^[\x20-\x7e]+$/.test(text)).toBe(true);
    expect(formatPt(Date.UTC(2026, 6, 1, 19, 5))).toBe("Jul 1, 12:05 PM PT");
  });
});

test("the time left in the day reads in hours and minutes", () => {
  expect(timeLeft(5 * 3600_000 + 12 * 60_000 + 59_000)).toBe("5 h 12 min");
  expect(timeLeft(59 * 60_000)).toBe("59 min");
  expect(timeLeft(30_000)).toBe("less than a minute");
});
