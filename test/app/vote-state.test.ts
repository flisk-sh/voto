// Every answer the board can get about a vote, through the pure function the board uses (review lap 3, N5).
import { describe, expect, test } from "bun:test";
import { applyVoteAnswer, SEALED_TOAST, signInFor } from "../../src/app/lib/vote-state";

const start = { voted: ["a"], locked: false, error: "old" as string | null };

describe("applyVoteAnswer", () => {
  test("a vote cast: the launch joins the list once, the old error goes, the sealed toast shows", () => {
    const r = applyVoteAnswer(start, "b", { kind: "voted" }, true);
    expect(r.view).toEqual({ voted: ["a", "b"], locked: false, error: null });
    expect(r.effect).toEqual({ kind: "toast", body: SEALED_TOAST });
    expect(applyVoteAnswer(r.view, "b", { kind: "voted" }, true).view.voted).toEqual(["a", "b"]);
  });
  test("a vote taken back: the launch leaves the list and nothing is said", () => {
    const r = applyVoteAnswer(start, "a", { kind: "voted" }, false);
    expect(r.view.voted).toEqual([]);
    expect(r.effect).toEqual({ kind: "none" });
  });
  test("signed out: the person goes to sign-in and comes back to finish this vote; the list is untouched", () => {
    const r = applyVoteAnswer(start, "b", { kind: "signed_out" }, true);
    expect(r.effect).toEqual({ kind: "go", to: signInFor("b") });
    expect(signInFor("b")).toBe("/sign-in?next=%2F%3Fvote%3Db");
    expect(r.view).toEqual(start);
  });
  test("locked: votes close on the page, the list is untouched", () => {
    const r = applyVoteAnswer(start, "b", { kind: "locked" }, true);
    expect(r.view).toEqual({ ...start, locked: true });
    expect(r.effect).toEqual({ kind: "none" });
  });
  test("an error: the message is shown on the page and the list is untouched", () => {
    const r = applyVoteAnswer({ ...start, error: null }, "b", { kind: "error", message: "The vote could not be saved. Please try again." }, true);
    expect(r.view).toEqual({ voted: ["a"], locked: false, error: "The vote could not be saved. Please try again." });
    expect(r.effect).toEqual({ kind: "none" });
  });
});
