---
id: T9
title: "Build the reveal alarm: score the day, write results, correct a day"
layer: "app"
deps: ["T4", "T6", "T7"]
blocks: ["T13", "T15"]
acs: ["AC-12", "AC-13", "AC-14", "AC-15", "AC-22"]
files_hint: ["src/adapters/dayvotes/", "src/adapters/dayvotes/reveal.ts", "src/domain/trust/loader.ts", "test/adapters/dayvotes/reveal.test.ts"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T9 — Build the reveal alarm: score the day, write results, correct a day

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T4 — Build trust scoring, not-counted grouping and ranking in the domain, T6 — Build the D1 repositories, snapshot cache and test fixtures, T7 — Build the Day votes Durable Object: cast, take back, lock, seal · **Blocks:** T13 — Build the report, appeal, case, vote-detail, ban and correction endpoints, T15 — Build the cron dispatcher, day start, reveal hand-off, awards and seeding jobs · **Wave:** 5 (earliest wave this task can start in).
- **Lane:** shares `src/adapters/dayvotes/` with T7 — serialized behind T7.

## Why (user story)

> **As a** Visitor
> **I want** to see each past launch day's final rank and scores after the reveal
> **So that** I can find the products real people liked most
>
> — `spec.md §4, US-04, verbatim` · full text: [spec.md](../spec.md)

> **As a** Maker
> **I want** to see, after the reveal, how many of my launch's votes did not count, grouped by broad reason
> **So that** I understand my result without being able to see or game the exact rules
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

After 24:00 PT the object scores its own day with the current rules, writes ranks, scores and Maker totals to D1, and can re-score within the 3-day window.

## Inlined context

> **Chosen:** A Durable Object per launch day, the single authoritative store of votes. The seal becomes structural: no operation exists that returns a tally before the day closes; one-vote and vote-lock rules are enforced here; the object scores its own day in an alarm after 24:00 PT.
>
> — `adr/0003-keep-each-launch-days-votes-in-its-own-durable-object-until-the-reveal.md §Decision outcome, ADR-0003, verbatim` · full text: [0003-keep-each-launch-days-votes-in-its-own-durable-object-until-the-reveal.md](../adr/0003-keep-each-launch-days-votes-in-its-own-durable-object-until-the-reveal.md)

> **Chosen:** Save signals at vote and score at reveal. The vote path stays cheap, coordination can be seen across the whole day, and rules can be tuned before each reveal.
>
> — `adr/0005-capture-vote-signals-at-cast-time-and-score-trust-once-at-reveal.md §Decision outcome, ADR-0005, verbatim` · full text: [0005-capture-vote-signals-at-cast-time-and-score-trust-once-at-reveal.md](../adr/0005-capture-vote-signals-at-cast-time-and-score-trust-once-at-reveal.md)

> ```text
> # Day=Day votes, Trust=Trust scoring, DB=Catalog, Cron=Timed jobs, Cache=Page snapshots
>     Day->>Day: alarm after 24:00 PT closes the day
>     Day->>Trust: score each vote with current rules
>     Trust-->>Day: trust per vote and not-counted groups
>     Day->>DB: write scores, ranks, maker totals
>     Day->>DB: mark day revealed with correction window end
>     Cron->>DB: next tick sees the reveal
>     Cron->>Cache: drop sealed snapshots
> ```
>
> — `sad.md §6, «Critical flow 2: reveal after the day ends», abridged` · full text: [sad.md](../sad.md)

> Votes and signals stay in the Day votes object for 30 days so Moderators can review per-vote detail and re-score within the correction window; then they are deleted.
>
> — `sad.md §6, critical flow 2 note, verbatim` · full text: [sad.md](../sad.md)

> | Trust rules | Code in `domain/trust`, thresholds and weights from a deploy-time secret, never in the repo or any response | ADR-0011 |
>
> — `sad.md §8, Trust rules, verbatim` · full text: [sad.md](../sad.md)

> | Reveal scoring of a busy day may exceed the Durable Object's allowance on the free plan | Medium | Score in chunks across alarm runs; reveal deadline 15 min leaves room for several runs; load test with 20,000 votes | Tech Lead |
>
> — `sad.md §11, RISK reveal allowance, verbatim` · full text: [sad.md](../sad.md)

> | Losing the trust-rules secret loses the live thresholds | Medium | Keep an encrypted copy outside the repo; sample rules in tests let scoring run if it is lost | odykyi |
>
> — `sad.md §11, RISK trust-rules secret, verbatim` · full text: [sad.md](../sad.md)

> | Reveal finished after a launch day ends | ≤ 15 min after 24:00 PT | reveal job start/finish log |
> | Vote integrity | each Voter has at most one vote per launch; taking back a vote removes it fully | invariant check at reveal |
>
> — `spec.md §6, NFR Reveal finished after a launch day ends, Vote integrity, verbatim` · full text: [spec.md](../spec.md)

> ```text
> # Mod=user Moderator, UI=ui, S=service, V=data-store day votes, D=data-store catalog
>     alt more than 3 days after the reveal
>     else within the window
>         S->>V: re-score with the proven votes set to zero
>         V->>V: runs the same scoring with current rules
>         V->>D: writes new scores and ranks, corrected date
> ```
>
> — `sad.md §6, «US-06: Correct a revealed day, re-score steps», abridged` · full text: [sad.md](../sad.md)

> - **Retry:** If the alarm has not scored the day by 01:00 PT, the dispatcher re-arms it.
> - **Dead letter:** if the day is still unscored after 12 ticks (1 hour), the job is marked `dead` and an owner alert is sent by email (ADR-0012). The board then stays sealed, and that is the safe failure.
>
> — `contracts/events.md §day.revealed.v1, Retry, Dead letter, abridged` · full text: [events.md](../contracts/events.md)

**OQ-API-1 (open, not resolved here):** the 01:00 PT re-arm rule above appears in `events.md` but in no `sad.md` §6 flow. This task builds the re-arm entry point; T15 calls it.
>
> — `contracts/api-sync-report.md §Notes for later stages, OQ-API-1, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

> - [x] What rank do tied launches get at the reveal? Default now: tied launches share a rank, ordered by the earlier submission. — owner: Tech Lead, due: before sdd:tasks
>
> — `spec.md §8, OQ tie rank, verbatim` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Written only by this task's alarm and by a correction; a sealed day has no rows. `launch_day.corrected_at` and `correction_note` are set by a correction (T15 sets `revealed_at`).

- `launch_result` — `launch_id` TEXT PK, FK → `launch(id)`; `day` TEXT NOT NULL, FK → `launch_day(day)`; `rank` INTEGER NULL or ≥ 1; `score` INTEGER NOT NULL, ≥ 0; `votes_received` INTEGER NOT NULL, ≥ 0; `nc_automated`, `nc_coordinated`, `nc_low_trust` INTEGER NOT NULL DEFAULT 0, ≥ 0; `rules_version` TEXT NOT NULL; `scored_at`, `updated_at` INTEGER NOT NULL.

— `data-model.md §Entities and Indexes, launch_result, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface. `correctDay` (T13) calls `rescoreDay` defined here.

## Acceptance criteria

### AC-12 — happy path

> **Given** a launch day has ended and its reveal has run
> **When** a Visitor opens that day's results
> **Then** the Visitor sees every launch in order of score with its rank and its score as a whole number, and sees no raw vote count and no count of not-counted votes for any product
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

### AC-13 — domain invariant

> **Given** two Voters cast votes for the same launch, one from a long-standing active account and one from an account created today with no other activity
> **When** the day is revealed
> **Then** the long-standing account's vote adds more to the score than the new account's vote, and the new account's vote still adds something
>
> — `spec.md §5, AC-13, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — domain invariant

> **Given** a launch received votes from proven automation
> **When** the day is revealed
> **Then** those votes add nothing to the score, and the launch's score is never lowered below what its other votes earn
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

### AC-15 — happy path

> **Given** a Maker's launch day has been revealed and some of the launch's votes did not count fully
> **When** the Maker opens the results for their launch
> **Then** the Maker sees how many votes they received, how many votes' worth did not count (the missing trust, rounded to whole votes), split into broad reason groups (automated, coordinated groups, low-trust accounts, each vote under one main reason in that order), and never sees which Voter cast which vote or the exact rule that applied
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

### AC-22 — domain invariant

> **Given** a launch day was revealed less than 3 days ago
> **When** a Moderator proves that votes on it came from automation or organized voting
> **Then** the system re-scores the day, updates its ranks, and shows Visitors that the results were corrected and when; after 3 days the day is final and its awards are issued
>
> — `spec.md §5, AC-22, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] Alarm after 24:00 PT: `day_state` → closed; load votes per launch; read each launch's Maker from D1 for the self check; call `scoreVotes` with rules loaded from the deploy-time secret — `src/adapters/dayvotes/reveal.ts`, `src/domain/trust/loader.ts`
- [x] Score in chunks across alarm runs (progress kept in the object) so a 20,000-vote day stays inside the object's allowance; the whole reveal must finish within 15 minutes after 24:00 PT
- [x] Write `launch_result` rows (rank, whole-number score, `votes_received`, `nc_*`, `rules_version`) with one D1 `batch`; rank with the T4 function; set `day_state.state = scored` last
- [x] Invariant check before writing: no voter has more than one vote per launch; log a violation as a failed job row and stop
- [x] `rescoreDay(day, zeroed)`: allowed within 3 days after the reveal; sets trust 0 for the listed voters, reruns scoring with current rules, rewrites ranks, sets `corrected_at` and the note — `src/adapters/dayvotes/rescore.ts`
- [x] `rewriteRanks(day)`: recompute ranks after a pull or restore; a pulled launch has rank NULL — `src/adapters/dayvotes/ranks.ts`
- [x] Tests with the sample rules: a 20,000-vote day scores in several alarm runs; a rerun after a partial failure produces the same rows — `test/adapters/dayvotes/reveal.test.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| Trust-rules secret missing or unreadable | the alarm fails and is retried by the platform; the day stays sealed and the owner is alerted when the reveal is late (never score with guessed rules) |
| Alarm runs twice after a partial failure | results are replaced by primary key (`launch_id`); the outcome is the same |
| Launch with no votes | score 0 and still ranked; its Maker totals are 0 |
| A launch was pulled by a ban before scoring | excluded from ranks; rank NULL |
| Re-score after the window | refused with `day.final` |
| Re-score for voters who did not vote | ignored; only listed voters with a vote are zeroed |

## Definition of Done

- [x] a test reveals a day with established, new and automated voters and asserts the scores and the Maker totals by group (AC-13, AC-14, AC-15)
- [x] results show whole-number scores and ranks and no raw vote counts on any public field (AC-12; `votes_received` stays Maker/Moderator only)
- [x] a corrected day updates ranks and records the correction date (AC-22)
- [x] the chunked reveal of 20,000 sample votes finishes in the harness inside the allowance
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
