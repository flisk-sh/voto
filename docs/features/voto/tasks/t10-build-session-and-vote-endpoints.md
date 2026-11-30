---
id: T10
title: "Build the session, notice and vote endpoints"
layer: "ports"
deps: ["T6", "T7", "T8"]
blocks: ["T17", "T18", "T20"]
acs: ["AC-03", "AC-04", "AC-05", "AC-06"]
files_hint: ["src/api/session.ts", "src/api/votes.ts", "test/api/session.test.ts", "test/api/votes.test.ts"]
owner: "odykyi"
estimate: "7h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T10 — Build the session, notice and vote endpoints

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T6 — Build the D1 repositories, snapshot cache and test fixtures, T7 — Build the Day votes Durable Object: cast, take back, lock, seal, T8 — Build the guarded fetcher, login, Turnstile, mail and price-reader adapters · **Blocks:** T17 — Build the board, day results and sign-in screens (SCR-01, SCR-02, SCR-04), T18 — Build the listing page and the report dialog (SCR-03, SCR-11), T20 — Build My launches, My launch results and the account notice (SCR-07, SCR-08, SCR-14) · **Wave:** 5 (earliest wave this task can start in).
- **Lane:** own lane (`src/api/session.ts`, `src/api/votes.ts`).

## Why (user story)

> **As a** Voter
> **I want** to vote for any of today's launches and take a vote back until the vote lock
> **So that** I can support products I like and change my mind
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

Sign-in, the signed-in account, the notice list, and the vote and take-back calls that front the Day votes object.

## Inlined context

> ```text
> # U=user, UI=ui, S=service, X=external-system browser check, V=data-store day votes
>     alt not signed in
>     else signed in
>         S->>X: verify browser check token
>         X-->>S: passed or failed, kept as a signal
>         S->>V: cast vote with signals
>         alt after the 22:00 PT vote lock
>             V-->>S: locked
>             S-->>UI: votes for today locked at 22:00 PT
>         else already voted for this launch
>             V-->>S: already voted
>             S-->>UI: already voted, offer take back
>         else first vote
>             Note over S,V: persists vote with signals for this voter and launch
>             V-->>S: recorded
>             S-->>UI: your vote is sealed until the reveal
>         end
>     end
>     opt Voter takes the vote back before the lock
>         S->>V: remove vote
>         Note over S,V: persists removal, the vote is gone fully
>         V-->>S: removed
>         S-->>UI: vote removed
>     end
>     Note over S,V: A Maker voting for their own launch is recorded like any vote and scored zero at reveal
>     Note over U,S: Postcondition: at most one vote per voter per launch, no count returned
> ```
>
> — `sad.md §6, «US-02: Cast and take back a vote», abridged` · full text: [sad.md](../sad.md)

> | Authentication | Flisk Login token checked once, then a signed session cookie; GitHub and Google | ADR-0007 |
>
> — `sad.md §8, Authentication, verbatim` · full text: [sad.md](../sad.md)

> | Authorization | Roles Visitor, Voter, Maker (owns listing), Moderator (allow-list of accounts in config); checked in `api/` before any domain call | here |
>
> — `sad.md §8, Authorization, verbatim` · full text: [sad.md](../sad.md)

> | Seal | Before the reveal no route, loader, job or badge may read a tally; the Day votes object exposes no such operation | ADR-0003, ADR-0004 |
>
> — `sad.md §8, Seal, verbatim` · full text: [sad.md](../sad.md)

> - Rival sends fake votes to a competitor: those votes add nothing, are never shown publicly, and cannot trigger a ban without Moderator evidence.
>
> — `spec.md §6.1, abuse case, rival votes, verbatim` · full text: [spec.md](../spec.md)

> **Chosen:** Invisible Turnstile on each vote. It is free, runs in the background, and its failure is a strong automation signal at reveal.
>
> — `adr/0006-check-every-vote-with-an-invisible-turnstile-challenge.md §Decision outcome, ADR-0006, verbatim` · full text: [0006-check-every-vote-with-an-invisible-turnstile-challenge.md](../adr/0006-check-every-vote-with-an-invisible-turnstile-challenge.md)

> **Chosen:** Add Google to login.flisk.si. One shared, already reviewed login; Voto only checks the signed token and keeps a session cookie.
>
> — `adr/0007-sign-in-through-login-flisk-si-with-google-added.md §Decision outcome, ADR-0007, verbatim` · full text: [0007-sign-in-through-login-flisk-si-with-google-added.md](../adr/0007-sign-in-through-login-flisk-si-with-google-added.md)

> | Latency p95, cast or take back a vote | ≤ 300 ms | server timing per request |
>
> — `spec.md §6, NFR Latency p95, cast or take back a vote, verbatim` · full text: [spec.md](../spec.md)

**OQ-API-1 (open, not resolved here):** `account.banned` on `castVote` is in the contract, but the US-02 flow does not show the ban check. Build it as the contract says (check the active ban before the Day votes call); the flow itself is still to be drawn.
>
> — `contracts/api-sync-report.md §B, drift finding 4, abridged` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

Reads and updates `account` (`active_days`, `last_active_on`, once per PT day) and `notice` (`read_at`). No schema change.

- `account` — `id` TEXT PK; `provider` TEXT NOT NULL, CHECK in (`github`, `google`); `provider_user_id` TEXT NOT NULL, UNIQUE with `provider`; `provider_created_at` INTEGER NOT NULL; `display_name` TEXT NOT NULL; `avatar_url` TEXT; `email` TEXT; `active_days` INTEGER NOT NULL DEFAULT 0, ≥ 0; `last_active_on` TEXT; `state` TEXT NOT NULL DEFAULT `active`, CHECK in (`active`, `banned`); `created_at`, `updated_at` INTEGER NOT NULL.
- `notice` — `id` TEXT PK; `account_id` TEXT NOT NULL, FK → `account(id)`; `kind` TEXT NOT NULL, CHECK in (`ban`, `rejection`, `price_changed`, `appeal_outcome`, `report_outcome`, `claimed`); `subject_id` TEXT; `body` TEXT NOT NULL; `emailed_at` INTEGER; `read_at` INTEGER; `created_at` INTEGER NOT NULL.

— `data-model.md §Entities and Indexes, account, notice, abridged` · full text: [data-model.md](../data-model.md)

## API contract

- `POST /api/v1/session` (`createSession`) → `200` `Me` · request `SessionCreate`: `login_token` · errors: `401 auth.invalid_token`.
- `DELETE /api/v1/session` (`deleteSession`) → `204` · errors: `401 auth.required`.
- `GET /api/v1/me` (`getMe`) → `200` `Me` · errors: `401 auth.required`.
- `GET /api/v1/me/notices` (`listMyNotices`) → `200` `NoticePage` · errors: `401 auth.required`.
- `POST /api/v1/me/notices/{notice_id}/read` (`markNoticeRead`) → `204` · errors: `401 auth.required`, `404 resource.not_found`.
- `GET /api/v1/days/{day}/my-votes` (`listMyVotes`) → `200` `MyVotes` · errors: `401 auth.required`.
- `PUT /api/v1/launches/{launch_id}/vote` (`castVote`) → `200` `VoteReceipt` · request `VoteCast`: `turnstile_token` · errors: `401 auth.required`, `403 account.banned`, `404 resource.not_found`, `409 vote.already_voted`, `409 vote.locked`, `409 launch.not_live`.
- `DELETE /api/v1/launches/{launch_id}/vote` (`takeBackVote`) → `204` · errors: `401 auth.required`, `404 vote.not_found`, `409 vote.locked`.

— `contracts/openapi.yaml, operationId createSession, deleteSession, getMe, listMyNotices, markNoticeRead, listMyVotes, castVote, takeBackVote, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

### AC-03 — happy path

> **Given** a Voter is signed in and a launch is live today before the vote lock
> **When** the Voter votes for it
> **Then** the system records the vote, marks the launch as voted by this Voter, and tells the Voter that the vote opens with all others after the day ends
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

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

### AC-06 — authorization

> **Given** a Visitor is not signed in
> **When** the Visitor tries to vote
> **Then** the system does not record a vote and asks the Visitor to sign in with a GitHub or Google account first
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] `createSession`: verify the Flisk Login token, create or update the account (provider age stored), refuse a banned account with `account.banned`, set the session cookie — `src/api/session.ts`
- [x] `deleteSession`, `getMe` (account, `is_moderator` from the config allow-list, unread notice count), `listMyNotices`, `markNoticeRead` — `src/api/session.ts`
- [x] `castVote`: session → banned check → launch is live today (D1) → Turnstile verify (result stored as a signal) → Day votes `cast` with signals (`provider`, `provider_age_days`, `voto_active_days`, `is_self`) → `VoteReceipt` with `opens_at` = 24:00 PT; count the Voter's activity day — `src/api/votes.ts`
- [x] `takeBackVote`: session → Day votes `takeBack`; `204` on success — `src/api/votes.ts`
- [x] `listMyVotes(day)`: launch ids only, never a count — `src/api/votes.ts`
- [x] Contract tests against `openapi.yaml` examples for each status; a test that no response body for a sealed day contains a number that is a count — `test/api/`

## Edge cases

| Case | Behaviour |
|---|---|
| No session on `castVote` | `401 auth.required`; nothing recorded (AC-06) |
| Banned account | `403 account.banned` on sign-in and on cast |
| Second cast for a launch | `409 vote.already_voted` and the message offers the take-back (AC-04) |
| Cast or take back after 22:00 PT | `409 vote.locked`: "Votes for today locked at 22:00 Pacific Time." (AC-05) |
| Launch is not live today | `409 launch.not_live` |
| Turnstile failed or unreachable | `200`, vote kept with `turnstile_ok = 0`; never an error to the Voter |
| Take back with no vote | `404 vote.not_found` |

## Definition of Done

- [x] contract tests pass for every status of the eight operations
- [x] tests for AC-03, AC-04, AC-05, AC-06 pass through the endpoint with fake adapters
- [x] no response of any of these operations carries a vote count or rank
- [x] p95 of cast and take back in the test harness is under 300 ms
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
