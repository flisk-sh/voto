import type { VoteOutcome } from "./vote-client";

/** What the board knows about the person's votes: the launches they voted for, whether voting is closed, the last failure to show. */
export interface VoteView { voted: string[]; locked: boolean; error: string | null }
/** What the page does besides changing the view: say something once, or leave for sign-in. */
export type VoteEffect = { kind: "none" } | { kind: "toast"; body: string } | { kind: "go"; to: string };

export const SEALED_TOAST = "Vote sealed. Your vote opens with all others after the day ends.";
export const signInFor = (launchId: string) => `/sign-in?next=${encodeURIComponent(`/?vote=${launchId}`)}`;

/**
 * The board's answer to what the server said about a vote or a take-back (AC-03, AC-04, AC-06). Pure, so every answer kind is tested
 * without a page: `on` is true for a vote cast, false for one taken back. A vote that was already there (`vote.already_voted`) comes
 * back as "voted" from the client, so casting twice leaves one vote in the list and the button offers the take-back.
 */
export function applyVoteAnswer(view: VoteView, launchId: string, out: VoteOutcome, on: boolean): { view: VoteView; effect: VoteEffect } {
  switch (out.kind) {
    case "voted":
      return {
        view: { ...view, error: null, voted: on ? [...new Set([...view.voted, launchId])] : view.voted.filter((x) => x !== launchId) },
        effect: on ? { kind: "toast", body: SEALED_TOAST } : { kind: "none" },
      };
    case "signed_out":
      return { view, effect: { kind: "go", to: signInFor(launchId) } };
    case "locked":
      return { view: { ...view, locked: true }, effect: { kind: "none" } };
    case "error":
      return { view: { ...view, error: out.message }, effect: { kind: "none" } };
  }
}
