---
id: T5
title: "Build the vote rules and the moderation rules in the domain"
layer: "domain"
deps: ["T3"]
blocks: ["T7", "T13"]
acs: ["AC-04", "AC-05", "AC-11b", "AC-18", "AC-21", "AC-22"]
files_hint: ["src/domain/vote/", "src/domain/moderation/", "test/domain/vote/", "test/domain/moderation/"]
owner: "odykyi"
estimate: "7h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T5 — Build the vote rules and the moderation rules in the domain

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T3 — Build the launch calendar, launch rules and listing rules in the domain · **Blocks:** T7 — Build the Day votes Durable Object: cast, take back, lock, seal, T13 — Build the report, appeal, case, vote-detail, ban and correction endpoints · **Wave:** 3 (earliest wave this task can start in).
- **Lane:** own lane (`src/domain/vote/` and `src/domain/moderation/`).

## Why (user story)

> **As a** Voter
> **I want** to vote for any of today's launches and take a vote back until the vote lock
> **So that** I can support products I like and change my mind
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

> **As a** Moderator
> **I want** to review flagged submissions, reports and ban appeals
> **So that** spam stays off the board and no innocent Maker is punished for votes they did not organize
>
> — `spec.md §4, US-06, verbatim` · full text: [spec.md](../spec.md)

The pure decisions behind casting, taking back, locking, banning with evidence, appeals, case decisions and the 3-day correction window.

## Inlined context

> - Clarify decisions (2026-11-29): Moderators see per-vote detail only after the reveal; a revealed day can be corrected for 3 days, then it is final; a ban blocks the account and pulls the launch the organized votes went to; a Maker's vote for their own launch counts zero
>
> — `spec.md §1, Clarify decisions, votes and moderation, abridged` · full text: [spec.md](../spec.md)

> ```text
> # U=user, UI=ui, S=service, X=external-system browser check, V=data-store day votes
>     alt not signed in
>     else signed in
>         alt after the 22:00 PT vote lock
>             V-->>S: locked
>         else already voted for this launch
>             V-->>S: already voted
>         else first vote
>             V-->>S: recorded
>         end
>     end
>     opt Voter takes the vote back before the lock
>         V-->>S: removed
>     end
>     Note over S,V: A Maker voting for their own launch is recorded like any vote and scored zero at reveal
> ```
>
> — `sad.md §6, «US-02: Cast and take back a vote, decision branches», abridged` · full text: [sad.md](../sad.md)

> ```text
> # Mod=user Moderator, UI=ui, S=service, D=data-store catalog, V=data-store day votes, X=external-system email
>     alt not a Moderator
>         S-->>UI: denied, nothing about the queue shown
>     else Moderator
>         alt flagged submission
>             S->>D: saves decision, launch scheduled or rejected
>         else ban review on a launch
>             S->>D: reads the day's reveal state
>             alt day still sealed
>                 S-->>UI: vote detail hidden until the reveal
>             else revealed
>                 S->>D: saves ban, removes the launch from its day's results
>             end
>         else appeal
>             S->>D: restores everything if upheld
>         end
>     end
>     Note over Mod,S: Postcondition: a ban always has recorded evidence
> ```
>
> — `sad.md §6, «US-06: Keep the board clean, decision branches», abridged` · full text: [sad.md](../sad.md)

> ```text
> # Mod=user Moderator, UI=ui, S=service, V=data-store day votes, D=data-store catalog
>     S->>D: reads the day's correction window end
>     alt more than 3 days after the reveal
>         S-->>UI: day is final, cannot be re-scored
>     else within the window
>         S-->>UI: day corrected, Visitors see when
>     end
> ```
>
> — `sad.md §6, «US-06: Correct a revealed day», abridged` · full text: [sad.md](../sad.md)

> | Authorization | Roles Visitor, Voter, Maker (owns listing), Moderator (allow-list of accounts in config); checked in `api/` before any domain call | here |
>
> — `sad.md §8, Authorization, verbatim` · full text: [sad.md](../sad.md)

> | Time | Every rule uses the Pacific Time calendar day (America/Los_Angeles, daylight saving included); shown with the reader's local time beside it | `domain/launch` |
>
> — `sad.md §8, Time, verbatim` · full text: [sad.md](../sad.md)

**OQ-API-1 (open, not resolved here):** the ban check on vote, submit and claim, the resubmit-after-rejection flow, the relaunch request, vote-detail expiry and the already-decided case have no `sad.md` §6 flow yet. This task implements them from `contracts/openapi.yaml` and the ACs only; the missing flows do not block it.
>
> — `contracts/api-sync-report.md §Open questions, OQ-API-1, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-04 — domain invariant

> **Given** a Voter voted for a launch earlier today
> **When** the Voter tries to vote for the same launch again
> **Then** the system keeps one vote only and shows the Voter they already voted, with the option to take it back
>
> — `spec.md §5, AC-04, verbatim` · full text: [spec.md](../spec.md)

### AC-05 — domain invariant

> **Given** the vote lock for today has passed
> **When** a Voter tries to cast or take back a vote for today's launch
> **Then** the system blocks it and tells the Voter that votes for today locked at 22:00 Pacific Time
>
> — `spec.md §5, AC-05, verbatim` · full text: [spec.md](../spec.md)

### AC-11b — error

> **Given** a flagged submission is waiting for a Moderator
> **When** the Moderator rejects it
> **Then** the Maker is told the reason, the listing stays visible to the Maker as rejected, and the Maker can fix it and send it for review once more
>
> — `spec.md §5, AC-11b, verbatim` · full text: [spec.md](../spec.md)

### AC-18 — domain invariant

> **Given** a launch received many votes from automation or a coordinated group
> **When** a Moderator considers banning its Maker
> **Then** the system allows a ban only when the Moderator records evidence that the Maker organized the votes; the ban stops the account from signing in, voting and submitting, removes that launch from its day's results, and leaves the Maker's other listings in place; the Maker is told the ban and the reason by email and on their next visit and can appeal; an upheld appeal restores everything
>
> — `spec.md §5, AC-18, verbatim` · full text: [spec.md](../spec.md)

### AC-21 — authorization

> **Given** a launch day is sealed
> **When** a Moderator tries to see the votes of any launch that day
> **Then** the system shows nothing about them; per-vote detail (which accounts voted, when, and how they cluster) opens to Moderators only after the reveal
>
> — `spec.md §5, AC-21, verbatim` · full text: [spec.md](../spec.md)

### AC-22 — domain invariant

> **Given** a launch day was revealed less than 3 days ago
> **When** a Moderator proves that votes on it came from automation or organized voting
> **Then** the system re-scores the day, updates its ranks, and shows Visitors that the results were corrected and when; after 3 days the day is final and its awards are issued
>
> — `spec.md §5, AC-22, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] `decideCast(dayState, existingVote, now, launch, voter)` → `recorded` | `already_voted` | `locked` | `not_live`; mark `is_self` when the voter is the launch's Maker (AC-03b); `decideTakeBack` → `removed` | `locked` | `not_found` — `src/domain/vote/rules.ts`
- [x] `assertNotBanned(account, activeBan)` used by vote, submit and claim — `src/domain/moderation/ban.ts`
- [x] `canSeeVoteDetail(dayState)`: only after the reveal; `voteDetailExpired(day, now)`: more than 30 days after the day (AC-21) — `src/domain/moderation/detail.ts`
- [x] `decideBan(input)`: requires non-blank evidence and a revealed day; effects = account banned, launch pulled from results, other listings untouched; `decideAppeal`: upheld lifts the ban and restores the launch, closed leaves it (AC-18) — `src/domain/moderation/ban.ts`
- [x] `canCorrect(day, now)`: within 3 days after the reveal, else `day.final` (AC-22) — `src/domain/moderation/correction.ts`
- [x] Case state machine: `open` → `decided` once; a second decision returns `already_decided`; a reject needs a reason; report reasons `spam`, `wrong`, `organized_votes` — `src/domain/moderation/cases.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| Second vote for the same launch | `already_voted`; one vote stays (AC-04) |
| Cast or take back at or after 22:00 PT | `locked` with the message that votes for today locked at 22:00 Pacific Time (AC-05) |
| Maker votes for their own launch | recorded like any vote with `is_self`; no different response (AC-03b) |
| Ban with no evidence | refused (`ban.evidence_required`); no state changes (AC-18) |
| Vote detail asked for on a sealed day | refused with `day.sealed`, for Moderators too (AC-21) |
| Re-score on day 4 after the reveal | refused with `day.final` (AC-22) |
| Two Moderators decide one case | the first wins; the second gets `case.already_decided` |
| Appeal while another appeal is waiting | refused with `ban.appeal_open` |

## Definition of Done

- [x] unit tests cover every decision above and every branch in the inlined flows
- [x] ban effects are tested as data (account state, launch state, other listings untouched), not as I/O
- [x] the domain imports nothing from Cloudflare
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
