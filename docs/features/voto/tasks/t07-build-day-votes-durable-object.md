---
id: T7
title: "Build the Day votes Durable Object: cast, take back, lock, seal"
layer: "infra"
deps: ["T5"]
blocks: ["T9", "T10", "T13"]
acs: ["AC-03", "AC-03b", "AC-04", "AC-05", "AC-21"]
files_hint: ["src/adapters/dayvotes/", "docs/features/voto/migrations/dayvotes/01_create_day_votes.up.sql", "docs/features/voto/migrations/dayvotes/01_create_day_votes.down.sql", "test/adapters/dayvotes/"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T7 — Build the Day votes Durable Object: cast, take back, lock, seal

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T5 — Build the vote rules and the moderation rules in the domain · **Blocks:** T9 — Build the reveal alarm: score the day, write results, correct a day, T10 — Build the session, notice and vote endpoints, T13 — Build the report, appeal, case, vote-detail, ban and correction endpoints · **Wave:** 4 (earliest wave this task can start in).
- **Lane:** shares `src/adapters/dayvotes/` with T9 — serialized: T9 depends on this task.

## Why (user story)

> **As a** Voter
> **I want** to vote for any of today's launches and take a vote back until the vote lock
> **So that** I can support products I like and change my mind
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

The single authoritative store of votes for one launch day; it enforces one vote and the lock, and by construction has no operation that returns a tally.

## Inlined context

> **Chosen:** A Durable Object per launch day, the single authoritative store of votes. The seal becomes structural: no operation exists that returns a tally before the day closes; one-vote and vote-lock rules are enforced here; the object scores its own day in an alarm after 24:00 PT.
>
> — `adr/0003-keep-each-launch-days-votes-in-its-own-durable-object-until-the-reveal.md §Decision outcome, ADR-0003, verbatim` · full text: [0003-keep-each-launch-days-votes-in-its-own-durable-object-until-the-reveal.md](../adr/0003-keep-each-launch-days-votes-in-its-own-durable-object-until-the-reveal.md)

> | Seal | Before the reveal no route, loader, job or badge may read a tally; the Day votes object exposes no such operation | ADR-0003, ADR-0004 |
>
> — `sad.md §8, Seal, verbatim` · full text: [sad.md](../sad.md)

> | Seal integrity | 0 counts or ranks of a sealed day exposed through any page, feed, badge, export or response | automated test on every release plus a daily probe |
>
> — `spec.md §6, NFR Seal integrity, verbatim` · full text: [spec.md](../spec.md)

> - **How verify:** automated test on every release plus a daily probe (spec §6); a unit test that the Day votes object has no tally operation before close.
>
> — `sad.md §10, QG-1, verbatim` · full text: [sad.md](../sad.md)

> Votes and signals stay in the Day votes object for 30 days so Moderators can review per-vote detail and re-score within the correction window; then they are deleted.
>
> — `sad.md §6, critical flow 2 note, verbatim` · full text: [sad.md](../sad.md)

> ```text
> # Web=Web frontend, API=Backend service, TS=Turnstile, Day=Day votes
>     API->>Day: cast vote with signals
>     Day-->>API: recorded, already voted, or locked after 22:00 PT
> ```
>
> — `sad.md §6, «Critical flow 1: cast a vote on a sealed day, Day votes steps», abridged` · full text: [sad.md](../sad.md)

> | Vote integrity | each Voter has at most one vote per launch; taking back a vote removes it fully | invariant check at reveal |
> | Latency p95, cast or take back a vote | ≤ 300 ms | server timing per request |
> | Throughput, votes | ≥ 50 votes per second in a burst of up to 5 minutes | load test before launch |
>
> — `spec.md §6, NFR Vote integrity, Latency p95, cast or take back a vote, Throughput, votes, verbatim` · full text: [spec.md](../spec.md)

> **Alarms** the object arms for itself: 22:00 PT to lock the votes; after 24:00 PT to score the day (T9 owns the scoring body); 30 days after the day to delete its votes.
>
> — `contracts/events.md §Channel day-votes-alarm, Producer, abridged` · full text: [events.md](../contracts/events.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Staged migration: `docs/features/voto/migrations/dayvotes/01_create_day_votes.up.sql / .down.sql (Day votes database, applied by the Durable Object, not by D1)`.

- `day_state` — `id` INTEGER PK, = 1; `day` TEXT NOT NULL; `state` TEXT NOT NULL DEFAULT `open`, CHECK in (`open`, `locked`, `scored`); `scored_at` INTEGER; `delete_after` INTEGER. (Day votes store)
- `vote` — `voter_id` TEXT NOT NULL, PK with `launch_id`; `launch_id` TEXT NOT NULL; `cast_at` INTEGER NOT NULL; `is_self` INTEGER NOT NULL DEFAULT 0, 0 or 1; `turnstile_ok` INTEGER NOT NULL, 0 or 1; `provider` TEXT NOT NULL, CHECK in (`github`, `google`); `provider_age_days`, `voto_active_days` INTEGER NOT NULL, ≥ 0; `signals` TEXT NOT NULL DEFAULT `'{}'`. (Day votes store)
- `vote_score` — `launch_id` TEXT NOT NULL, PK with `voter_id`; `voter_id` TEXT NOT NULL; `trust` REAL NOT NULL, 0 to 1; `reason` TEXT NOT NULL, CHECK in (`counted`, `self`, `automated`, `coordinated`, `low_trust`); `cluster_id` TEXT. (Day votes store)

**Indexes and unique keys it relies on:**

| Index | Columns | Query it serves |
|---|---|---|
| `vote` PK | (`voter_id`, `launch_id`) | US-02 already voted, did-I-vote, take back |
| `idx_vote_launch` | `vote` (`launch_id`, `cast_at`) | reveal scoring per launch; US-06 per-vote detail |
| `vote_score` PK | (`launch_id`, `voter_id`) | Maker totals by reason, correction re-score |

— `data-model.md §Entities and Indexes, day_state, vote, vote_score, abridged` · full text: [data-model.md](../data-model.md)

## API contract

Internal — no API surface. The Worker calls the object through a typed stub (`cast`, `takeBack`, `myVotes`, and after the reveal `votesForLaunch`); T10 and T13 own the callers.

## Acceptance criteria

### AC-03 — happy path

> **Given** a Voter is signed in and a launch is live today before the vote lock
> **When** the Voter votes for it
> **Then** the system records the vote, marks the launch as voted by this Voter, and tells the Voter that the vote opens with all others after the day ends
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

### AC-03b — domain invariant

> **Given** a Maker's own product is launching today
> **When** the Maker votes for it
> **Then** the vote is accepted like any other but adds nothing to the score, and is not listed under any not-counted reason
>
> — `spec.md §5, AC-03b, verbatim` · full text: [spec.md](../spec.md)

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

### AC-21 — authorization

> **Given** a launch day is sealed
> **When** a Moderator tries to see the votes of any launch that day
> **Then** the system shows nothing about them; per-vote detail (which accounts voted, when, and how they cluster) opens to Moderators only after the reveal
>
> — `spec.md §5, AC-21, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] Apply the staged `dayvotes/01_create_day_votes` SQL when the object starts (SQLite storage, one database per launch day) — `src/adapters/dayvotes/schema.ts`
- [x] Operations: `cast(voter, launch, signals)` → `recorded` | `already_voted` | `locked`; `takeBack(voter, launch)` → `removed` | `locked` | `not_found`; `myVotes(voter)` → launch ids only; no operation returns a count, rank or tally while `day_state.state` is not `scored` — `src/adapters/dayvotes/day-votes.ts`
- [x] Lock: alarm at 22:00 PT sets `locked`; a cast or take back at or after the lock returns `locked` even if the alarm has not yet run (compare with `voteLockAt(day)` from T3)
- [x] `votesForLaunch(launch)` and `voteScores(launch)` return data only when `scored`, otherwise `sealed` (AC-21); after 30 days they return `expired`
- [x] Delete alarm: wipe the store 30 days after the day — `src/adapters/dayvotes/alarms.ts`
- [x] Seal tests: an interface test that lists the object's public methods and fails if one can return a tally pre-close; behaviour tests for AC-03/04/05 with fake clocks; a burst test of 50 votes per second for 5 minutes in a test harness — `test/adapters/dayvotes/`

## Edge cases

| Case | Behaviour |
|---|---|
| Two casts by one voter for one launch arrive together | the object runs them one after the other; the second returns `already_voted` |
| Cast exactly at 22:00:00 PT | `locked` |
| Take back after a take back | `not_found` |
| Moderator asks for vote detail on a sealed day | `sealed`; nothing about votes (AC-21) |
| Alarm retries after a platform failure | lock and delete alarms are idempotent |
| Maker votes for their own launch | stored with `is_self = 1`; the response is the same as for any vote (AC-03b) |

## Definition of Done

- [x] the interface test proves no pre-close operation can return a tally (QG-1)
- [x] tests for AC-03, AC-04, AC-05, AC-21 pass; the burst test records p95 under 300 ms in the harness
- [x] the staged Day votes migration applies and reverts on an empty store
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
