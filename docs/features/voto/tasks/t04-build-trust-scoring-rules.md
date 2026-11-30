---
id: T4
title: "Build trust scoring, not-counted grouping and ranking in the domain"
layer: "domain"
deps: ["T1"]
blocks: ["T9"]
acs: ["AC-03b", "AC-13", "AC-14", "AC-15"]
files_hint: ["src/domain/trust/", "test/domain/trust/", "test/fixtures/trust-rules.sample.ts"]
owner: "odykyi"
estimate: "7h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T4 — Build trust scoring, not-counted grouping and ranking in the domain

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T1 — Scaffold the Voto Worker, tooling, route table and error outcomes · **Blocks:** T9 — Build the reveal alarm: score the day, write results, correct a day · **Wave:** 2 (earliest wave this task can start in).
- **Lane:** own lane (`src/domain/trust/` belongs to this task alone).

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

The scoring function the reveal runs: per-vote trust, one main reason per vote, whole-number scores, Maker totals by broad reason, and the ranking.

## Inlined context

> Committed approach: a separate daily launch board, Voto, for any product. Every launch day is sealed: no counts, no ranks, a fresh shuffle for each person viewing the board. Each vote counts by the trust of the account that cast it, so automation counts nothing and new accounts count a little rather than being thrown out. After the day ends the rank is revealed; each Maker privately sees how many of their votes did not count, grouped into broad reasons, without the exact rules that would teach cheaters what to change. Bad votes never count against the product that received them.
>
> — `spec.md §1, Committed approach, verbatim` · full text: [spec.md](../spec.md)

> - Clarify decisions (2026-11-29): a Maker's not-counted total is the missing trust in whole votes; trust comes from the sign-in provider's account age plus activity on Voto
>
> — `spec.md §1, Clarify decisions, trust, abridged` · full text: [spec.md](../spec.md)

> **Chosen:** Save signals at vote and score at reveal. The vote path stays cheap, coordination can be seen across the whole day, and rules can be tuned before each reveal.
>
> — `adr/0005-capture-vote-signals-at-cast-time-and-score-trust-once-at-reveal.md §Decision outcome, ADR-0005, verbatim` · full text: [0005-capture-vote-signals-at-cast-time-and-score-trust-once-at-reveal.md](../adr/0005-capture-vote-signals-at-cast-time-and-score-trust-once-at-reveal.md)

> **Chosen:** Open code, secret thresholds. The logic is reviewable and tested with sample thresholds, while the live numbers stay out of the repo and every response.
>
> — `adr/0011-keep-trust-rule-thresholds-in-a-deploy-time-secret-code-open.md §Decision outcome, ADR-0011, verbatim` · full text: [0011-keep-trust-rule-thresholds-in-a-deploy-time-secret-code-open.md](../adr/0011-keep-trust-rule-thresholds-in-a-deploy-time-secret-code-open.md)

> | Trust rules | Code in `domain/trust`, thresholds and weights from a deploy-time secret, never in the repo or any response | ADR-0011 |
>
> — `sad.md §8, Trust rules, verbatim` · full text: [sad.md](../sad.md)

> - Publishing the exact anti-cheat rules or per-vote reasons; that disclosure is what lets cheaters adapt.
>
> — `spec.md §3, non-goal, rules, verbatim` · full text: [spec.md](../spec.md)

> ```text
> # Day=Day votes, Trust=Trust scoring, DB=Catalog, Cron=Timed jobs, Cache=Page snapshots
>     Day->>Trust: score each vote with current rules
>     Trust-->>Day: trust per vote and not-counted groups
>     Day->>DB: write scores, ranks, maker totals
>     Day->>DB: mark day revealed with correction window end
> ```
>
> — `sad.md §6, «Critical flow 2: reveal after the day ends, scoring steps», abridged` · full text: [sad.md](../sad.md)

> - [x] What rank do tied launches get at the reveal? Default now: tied launches share a rank, ordered by the earlier submission. — owner: Tech Lead, due: before sdd:tasks
>
> — `spec.md §8, OQ tie rank, verbatim` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Read-only shape of the inputs and outputs. The domain reads and writes no storage; T7 and T9 do.

- `vote` — `voter_id` TEXT NOT NULL, PK with `launch_id`; `launch_id` TEXT NOT NULL; `cast_at` INTEGER NOT NULL; `is_self` INTEGER NOT NULL DEFAULT 0, 0 or 1; `turnstile_ok` INTEGER NOT NULL, 0 or 1; `provider` TEXT NOT NULL, CHECK in (`github`, `google`); `provider_age_days`, `voto_active_days` INTEGER NOT NULL, ≥ 0; `signals` TEXT NOT NULL DEFAULT `'{}'`. (Day votes store)
- `vote_score` — `launch_id` TEXT NOT NULL, PK with `voter_id`; `voter_id` TEXT NOT NULL; `trust` REAL NOT NULL, 0 to 1; `reason` TEXT NOT NULL, CHECK in (`counted`, `self`, `automated`, `coordinated`, `low_trust`); `cluster_id` TEXT. (Day votes store)

— `data-model.md §Entities and Indexes, vote, vote_score, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-03b — domain invariant

> **Given** a Maker's own product is launching today
> **When** the Maker votes for it
> **Then** the vote is accepted like any other but adds nothing to the score, and is not listed under any not-counted reason
>
> — `spec.md §5, AC-03b, verbatim` · full text: [spec.md](../spec.md)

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

## Checklist

- [x] Define `TrustRules` (weights and thresholds) as an injected value; ship only `test/fixtures/trust-rules.sample.ts` with clearly sample numbers; no real threshold in the repo — `src/domain/trust/rules.ts`
- [x] `scoreVotes(votes, rules)` → per vote `{trust 0..1, reason, cluster_id}`; reasons only `counted`, `self`, `automated`, `coordinated`, `low_trust`; a vote gets its one main reason in the order automated, coordinated, low trust — `src/domain/trust/score.ts`
- [x] A Maker vote for their own launch (`is_self`) gets trust 0 and reason `self`, and is left out of every not-counted total (AC-03b)
- [x] Automation (failed browser check, proven automation signals) gets trust 0; an account created today with no activity gets a small trust above 0; an established active account gets full trust (AC-13, AC-14)
- [x] `launchScore(votes)` = whole number, never below what the other votes earn; `notCounted(votes)` = missing trust per group rounded to whole votes, groups `automated`, `coordinated_groups`, `low_trust_accounts` — `src/domain/trust/totals.ts`
- [x] `rankLaunches(results)`: order by score; ties share a rank, ordered by the earlier submission (spec §8 default, kept in one function so it can change) — `src/domain/trust/rank.ts`
- [x] Property tests: more trust never lowers a score; adding a zero-trust vote never changes a score; the sum of per-group totals is within 1 vote per group of the total missing trust

## Edge cases

| Case | Behaviour |
|---|---|
| Day with no votes for a launch | score 0, `votes_received` 0, all not-counted groups 0 |
| One vote matches two reasons (automated and coordinated) | reported under the first in the order automated, coordinated groups, low-trust accounts (AC-15) |
| A rival sends fake votes to a competitor | those votes add 0 and are never subtracted; the score stays at what the other votes earn (AC-14) |
| Two launches with the same score | they share a rank, the earlier submission listed first (default, open question) |
| Thresholds secret unreadable | `scoreVotes` throws a named error; it never falls back to guessed numbers in production (T9 decides the retry) |

## Definition of Done

- [x] unit and property tests pass using only the sample rules file
- [x] a test shows the long-standing account adds more than the new account and the new account still adds more than 0 (AC-13)
- [x] a test shows automation adds 0 and never lowers a score (AC-14)
- [x] a test shows the Maker totals split by the three groups and never name a voter or a rule (AC-15)
- [x] no rule threshold appears in any file outside `test/`; every Hard Rule inlined above still holds
- [x] lint + typecheck clean
