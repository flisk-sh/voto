import { describe, expect, test } from "bun:test";
import { Outcome } from "../../../src/domain/errors";
import { dayEndsAt } from "../../../src/domain/launch/calendar";
import { assertNotBanned, decideAppeal, decideBan } from "../../../src/domain/moderation/ban";
import { decideCase, validReportReason } from "../../../src/domain/moderation/cases";
import { canCorrect } from "../../../src/domain/moderation/correction";
import { canSeeVoteDetail, voteDetailExpired } from "../../../src/domain/moderation/detail";

describe("assertNotBanned (OQ-API-1 ban check on vote, submit, claim)", () => {
  test("passes for an active account without a ban", () => expect(() => assertNotBanned({ state: "active" }, null)).not.toThrow());
  test("throws account.banned for a banned account or an active ban", () => {
    expect(() => assertNotBanned({ state: "banned" }, null)).toThrow(Outcome);
    try { assertNotBanned({ state: "active" }, { id: "b1" }); } catch (e) { expect((e as Outcome).code).toBe("account.banned"); }
  });
});

describe("vote detail (AC-21)", () => {
  test("only after the reveal", () => {
    expect(canSeeVoteDetail("scheduled")).toBe(false);
    expect(canSeeVoteDetail("live")).toBe(false);
    expect(canSeeVoteDetail("revealed")).toBe(true);
    expect(canSeeVoteDetail("final")).toBe(true);
  });
  test("expires more than 30 days after the day", () => {
    const end = dayEndsAt("2026-12-10");
    expect(voteDetailExpired("2026-12-10", end + 30 * 86_400_000 - 1)).toBe(false);
    expect(voteDetailExpired("2026-12-10", end + 30 * 86_400_000 + 1)).toBe(true);
  });
});

describe("decideBan (AC-18)", () => {
  const ok = { evidence: "twelve accounts from one network", dayState: "revealed" as const, accountId: "a1", launchId: "x1" };
  test("needs evidence", () => {
    for (const evidence of ["", "   ", "\n\t"]) expect(decideBan({ ...ok, evidence })).toEqual({ kind: "refused", code: "ban.evidence_required" });
  });
  test("needs a revealed day, a sealed day shows nothing (AC-21)", () => {
    for (const dayState of ["scheduled", "live"] as const) expect(decideBan({ ...ok, dayState })).toEqual({ kind: "refused", code: "day.sealed" });
  });
  test("effects: account banned, launch pulled, other listings untouched", () => {
    expect(decideBan(ok)).toEqual({ kind: "banned", effects: { account_state: "banned", launch_state: "pulled", launch_id: "x1", other_listings: "untouched", evidence: "twelve accounts from one network" } });
  });
});

describe("decideAppeal (AC-18)", () => {
  test("upheld lifts the ban and restores the launch to the revealed state", () => {
    expect(decideAppeal("upheld")).toEqual({ ban_state: "lifted", account_state: "active", launch_state: "revealed" });
  });
  test("closed (dismissed) leaves everything", () => expect(decideAppeal("dismissed")).toEqual({ ban_state: "active", account_state: "banned", launch_state: "pulled" }));
});

describe("canCorrect (AC-22)", () => {
  const revealed = 1_800_000_000_000;
  test("within 3 days of the reveal", () => {
    expect(canCorrect(revealed, revealed + 3 * 86_400_000)).toBe(true);
    expect(canCorrect(revealed, revealed + 3 * 86_400_000 + 1)).toBe(false);
  });
  test("not before a reveal", () => expect(canCorrect(null, revealed)).toBe(false));
});

describe("case state machine", () => {
  const open = { kind: "flagged_submission" as const, state: "open" as const };
  test("open to decided once, with a reason", () => {
    expect(decideCase(open, "approved", "looks real")).toEqual({ kind: "decided", decision: "approved" });
    expect(decideCase({ ...open, state: "decided" }, "rejected", "spam")).toEqual({ kind: "refused", code: "case.already_decided" });
  });
  test("a reject needs a reason; every decision needs one", () => {
    expect(decideCase(open, "rejected", "  ")).toEqual({ kind: "refused", code: "validation.failed" });
    expect(decideCase(open, "approved", "")).toEqual({ kind: "refused", code: "validation.failed" });
  });
  test("decisions are limited per kind", () => {
    expect(decideCase({ kind: "appeal", state: "open" }, "upheld", "r").kind).toBe("decided");
    expect(decideCase({ kind: "appeal", state: "open" }, "approved", "r").kind).toBe("refused");
    expect(decideCase({ kind: "report", state: "open" }, "dismissed", "r").kind).toBe("decided");
    expect(decideCase({ kind: "flagged_submission", state: "open" }, "upheld", "r").kind).toBe("refused");
    expect(decideCase({ kind: "relaunch_request", state: "open" }, "approved", "r").kind).toBe("decided");
  });
  test("report reasons are spam, wrong, organized_votes", () => {
    for (const r of ["spam", "wrong", "organized_votes"]) expect(validReportReason(r)).toBe(true);
    expect(validReportReason("meh")).toBe(false);
  });
});
