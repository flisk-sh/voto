import { describe, expect, test } from "bun:test";
import { formatPt } from "../../src/app/lib/time";

describe("formatPt (R19)", () => {
  test("is plain ASCII with an ordinary space before AM or PM, whatever the ICU version", () => {
    const text = formatPt("2026-12-10T02:00:00Z");
    expect(text).toBe("Dec 9, 6:00 PM PT");
    expect(/^[\x20-\x7e]+$/.test(text)).toBe(true);
    expect(formatPt(Date.UTC(2026, 6, 1, 19, 5))).toBe("Jul 1, 12:05 PM PT");
  });
});
