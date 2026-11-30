import { describe, expect, test } from "bun:test";
import { addDays, dayEndsAt, daysBetween, liveAt, monthKey, ptDay, voteLockAt, weekKey } from "../../../src/domain/launch/calendar";

const pt = (ms: number) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit", hour12: false }).format(ms);

describe("PT calendar", () => {
  test("ptDay uses the Pacific wall-clock day", () => {
    expect(ptDay(Date.UTC(2026, 11, 1, 7, 59))).toBe("2026-11-30"); // 23:59 PST
    expect(ptDay(Date.UTC(2026, 11, 1, 8, 0))).toBe("2026-12-01"); // 00:00 PST
    expect(ptDay(Date.UTC(2026, 6, 1, 6, 59))).toBe("2026-06-30"); // 23:59 PDT
    expect(ptDay(Date.UTC(2026, 6, 1, 7, 0))).toBe("2026-07-01");
  });
  test("liveAt, voteLockAt, dayEndsAt are 00:01, 22:00 and 24:00 PT in winter and summer", () => {
    for (const day of ["2026-12-15", "2026-07-15"]) {
      expect(pt(liveAt(day))).toBe("00:01");
      expect(ptDay(liveAt(day))).toBe(day);
      expect(pt(voteLockAt(day))).toBe("22:00");
      expect(ptDay(voteLockAt(day))).toBe(day);
      expect(pt(dayEndsAt(day))).toBe("00:00");
      expect(ptDay(dayEndsAt(day))).toBe(addDays(day, 1));
    }
  });
  test("stay at PT wall-clock times across the spring-forward change (2027-03-14)", () => {
    expect(pt(liveAt("2027-03-14"))).toBe("00:01");
    expect(pt(voteLockAt("2027-03-14"))).toBe("22:00");
    expect(pt(dayEndsAt("2027-03-14"))).toBe("00:00");
    expect(ptDay(dayEndsAt("2027-03-14"))).toBe("2027-03-15");
    // that day is only 23 hours long
    expect(dayEndsAt("2027-03-14") - liveAt("2027-03-14")).toBe(23 * 3600_000 - 60_000);
  });
  test("stay at PT wall-clock times across the fall-back change (2026-11-01)", () => {
    expect(pt(liveAt("2026-11-01"))).toBe("00:01");
    expect(pt(voteLockAt("2026-11-01"))).toBe("22:00");
    expect(ptDay(dayEndsAt("2026-11-01"))).toBe("2026-11-02");
    expect(dayEndsAt("2026-11-01") - liveAt("2026-11-01")).toBe(25 * 3600_000 - 60_000);
  });
  test("day arithmetic and keys", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-12-01", "2026-12-31")).toBe(30);
    expect(monthKey("2026-12-31")).toBe("2026-12");
    expect(weekKey("2026-12-31")).toBe("2026-W53");
    expect(weekKey("2027-01-03")).toBe("2026-W53");
    expect(weekKey("2027-01-04")).toBe("2027-W01");
    expect(weekKey("2026-03-02")).toBe("2026-W10");
  });
});
