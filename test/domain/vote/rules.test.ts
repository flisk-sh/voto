import { describe, expect, test } from "bun:test";
import { liveAt, voteLockAt } from "../../../src/domain/launch/calendar";
import { decideCast, decideTakeBack } from "../../../src/domain/vote/rules";

const launch = { state: "live" as const, day: "2026-12-10", maker_id: "maker1" };
const voter = { id: "voter1" };
const base = { launch, voter, activeBan: false, existingVote: false, now: liveAt("2026-12-10") + 3600_000 };

describe("decideCast (AC-03, AC-04, AC-05, AC-03b)", () => {
  test("first vote is recorded", () => expect(decideCast(base)).toEqual({ kind: "recorded", is_self: false }));
  test("a second vote for the same launch is already_voted (AC-04)", () => expect(decideCast({ ...base, existingVote: true }).kind).toBe("already_voted"));
  test("at or after 22:00 PT it is locked (AC-05)", () => {
    expect(decideCast({ ...base, now: voteLockAt("2026-12-10") - 1 }).kind).toBe("recorded");
    expect(decideCast({ ...base, now: voteLockAt("2026-12-10") }).kind).toBe("locked");
    expect(decideCast({ ...base, now: voteLockAt("2026-12-10") + 60_000, existingVote: true }).kind).toBe("locked");
  });
  test("a launch that is not live today is not_live", () => {
    for (const state of ["scheduled", "flagged", "rejected", "revealed", "pulled"] as const)
      expect(decideCast({ ...base, launch: { ...launch, state } }).kind).toBe("not_live");
  });
  test("the Maker's own vote is recorded with is_self and looks the same otherwise (AC-03b)", () => {
    expect(decideCast({ ...base, voter: { id: "maker1" } })).toEqual({ kind: "recorded", is_self: true });
  });
  test("a banned account is refused before anything else", () => expect(decideCast({ ...base, activeBan: true }).kind).toBe("banned"));
});

describe("decideTakeBack (AC-05)", () => {
  const withVote = { ...base, existingVote: true };
  test("removes an existing vote before the lock", () => expect(decideTakeBack(withVote).kind).toBe("removed"));
  test("not_found without a vote", () => expect(decideTakeBack(base).kind).toBe("not_found"));
  test("locked at 22:00 PT and after the day, even with a vote", () => {
    expect(decideTakeBack({ ...withVote, now: voteLockAt("2026-12-10") }).kind).toBe("locked");
    expect(decideTakeBack({ ...withVote, launch: { ...launch, state: "revealed" } }).kind).toBe("locked");
  });
  test("a banned account is refused", () => expect(decideTakeBack({ ...withVote, activeBan: true }).kind).toBe("banned"));
});
