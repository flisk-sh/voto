---
id: T20
title: "Build My launches, My launch results and the account notice (SCR-07, SCR-08, SCR-14)"
layer: "ui"
deps: ["T10", "T11", "T13", "T14"]
blocks: ["T23"]
acs: ["AC-07", "AC-11", "AC-11b", "AC-15", "AC-16", "AC-18", "AC-19", "AC-22", "AC-24"]
files_hint: ["src/app/routes/my-launches.tsx", "src/app/routes/my-results.tsx", "src/app/routes/account-notice.tsx", "test/app/my-launches.test.tsx", "test/app/my-results.test.tsx", "test/app/account-notice.test.tsx"]
owner: "odykyi"
estimate: "8h"
context_budget: "L"   # justified: three screens with 15 states share the Maker's private view; split further would copy the seal and probe rules twice
status: "done"
step: "COMMIT"
---

# T20 — Build My launches, My launch results and the account notice (SCR-07, SCR-08, SCR-14)

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T10 — Build the session, notice and vote endpoints, T11 — Build the submit, edit, move-day, review and relaunch endpoints, T13 — Build the report, appeal, case, vote-detail, ban and correction endpoints, T14 — Build the board, day results, launch results, listing and mentions read endpoints · **Blocks:** T23 — Verify the seal end to end, the daily seal probe, and the load and CPU budget · **Wave:** 7 (earliest wave this task can start in).
- **Lane:** own lane (the three route files named above).

## Why (user story)

> **As a** Maker
> **I want** to see, after the reveal, how many of my launch's votes did not count, grouped by broad reason
> **So that** I understand my result without being able to see or game the exact rules
>
> — `spec.md §4, US-05, verbatim` · full text: [spec.md](../spec.md)

A Maker sees where each launch stands, reads the private not-counted totals by broad reason after the reveal, and a banned account sees why and can appeal.

## Inlined context

> **SCR-07 — My launches**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Rows show each launch's state: Live, Scheduled (goes live 00:01 PT, AC-07), Waiting for a Moderator (AC-11), Not approved with reason + Fix it once (AC-11b), Revealed | TabList, List / Item, StatusDot, Badge, Thumbnail, Timestamp, Button |
> | price_changed | A listing's price changed: ask to update (AC-19) | Banner (warning), Button |
> | empty | No listings yet | EmptyState, Button |
> | loading | List request in flight | Skeleton |
> | error | Request failed | N/A: no own error state. A failed list falls back to the shared page error (SCR-01 error pattern) and is not drawn again |
>
> — `screens.md §SCR-07, states, components, abridged` · full text: [screens.md](../screens.md)

> **SCR-08 — My launch results**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Maker, day revealed: votes received, votes' worth not counted by reason group, rank, score (AC-15) | Card, MetadataList, List / Item, Badge, Button (Get the launch badge) |
> | sealed | Day not revealed yet: nothing shown about votes (AC-02, `day.sealed`) | Banner (info) |
> | corrected | Day re-scored within the window (AC-22) | Banner (warning), Timestamp |
> | pulled | Launch removed from the day by a ban (AC-18) | Banner (danger), Link (to SCR-14) |
> | public_only | Not the Maker: public rank + score only (AC-16, `launch.not_owner`) | Card, Text |
> | loading | Request in flight | Skeleton |
> | error | Request failed | N/A: no own error state. A failed request falls back to the shared page error (SCR-01 error pattern) and is not drawn again |
>
> — `screens.md §SCR-08, states, components, abridged` · full text: [screens.md](../screens.md)

> **SCR-14 — Account notice**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Banned account: reason + appeal form (AC-18) | Banner (danger), Card, FormLayout, TextArea, Button |
> | appeal_sent | Appeal accepted, outcome to follow | Banner (success) |
> | appeal_open | One appeal already waiting (`ban.appeal_open`) | Banner (info) |
> | notices | Not banned: list of rejection, price-changed, report and appeal outcomes (AC-11b, AC-19, AC-24) | Card, List / Item, Badge, Link |
> | empty | No notices | EmptyState |
>
> — `screens.md §SCR-14, states, components, abridged` · full text: [screens.md](../screens.md)

**Reuse, do not invent:** build only from the Astryx components named in the tables above (`docs/design-system.md` inventory); register no new component.

> ```text
> # U=user, UI=ui, S=service, D=data-store catalog
>     U->>UI: opens a launch's results (SCR-08 or own row in SCR-02)
>     alt the person is the launch's Maker or a Moderator
>         S-->>UI: votes received, votes' worth not counted by broad reason
>     else anyone else
>         S-->>UI: public rank and score only
>     end
>     UI-->>U: shows the allowed view
> ```
>
> — `sad.md §6, «US-05: Understand my not-counted votes, screen steps», abridged` · full text: [sad.md](../sad.md)

> - Cheater probes the filter by reading reasons: only broad totals after the reveal, never per vote or per rule.
>
> — `spec.md §6.1, abuse case, probing, verbatim` · full text: [spec.md](../spec.md)

> | Seal | Before the reveal no route, loader, job or badge may read a tally; the Day votes object exposes no such operation | ADR-0003, ADR-0004 |
>
> — `sad.md §8, Seal, verbatim` · full text: [sad.md](../sad.md)

> - **Errors:** inline on the field (`Field` error) for forms; a `Banner` at the top of the page for page-level blocks (locked listing, vote lock, ban); a `Toast` only to confirm a finished action, never for an error that needs reading.
>
> — `docs/design-system.md §Interaction & writing conventions, Errors, verbatim` · full text: [design-system.md](../../../design-system.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. The screen calls its loaders and actions into the API modules named in "Blocked by"; it adds no endpoint.

## Acceptance criteria

### AC-07 — happy path

> **Given** a Voter is signed in
> **When** the Voter submits a product with a name, tagline, website, category, kind, platforms, pricing model and a launch day from 2 to 60 days ahead
> **Then** the system creates the listing, makes the Voter its Maker, confirms the launch day, and says the launch goes live at 00:01 Pacific Time that day
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-11 — error

> **Given** a submission is flagged by the automatic spam check
> **When** the Maker views their submission
> **Then** the Maker sees that it is waiting for a Moderator, and the launch does not go live on any launch day until a Moderator approves it
>
> — `spec.md §5, AC-11, verbatim` · full text: [spec.md](../spec.md)

### AC-11b — error

> **Given** a flagged submission is waiting for a Moderator
> **When** the Moderator rejects it
> **Then** the Maker is told the reason, the listing stays visible to the Maker as rejected, and the Maker can fix it and send it for review once more
>
> — `spec.md §5, AC-11b, verbatim` · full text: [spec.md](../spec.md)

### AC-15 — happy path

> **Given** a Maker's launch day has been revealed and some of the launch's votes did not count fully
> **When** the Maker opens the results for their launch
> **Then** the Maker sees how many votes they received, how many votes' worth did not count (the missing trust, rounded to whole votes), split into broad reason groups (automated, coordinated groups, low-trust accounts, each vote under one main reason in that order), and never sees which Voter cast which vote or the exact rule that applied
>
> — `spec.md §5, AC-15, verbatim` · full text: [spec.md](../spec.md)

### AC-16 — authorization

> **Given** a Voter is not the Maker of a launch
> **When** the Voter opens that launch's results
> **Then** the Voter sees only the public rank and score, and nothing about that launch's not-counted votes
>
> — `spec.md §5, AC-16, verbatim` · full text: [spec.md](../spec.md)

### AC-18 — domain invariant

> **Given** a launch received many votes from automation or a coordinated group
> **When** a Moderator considers banning its Maker
> **Then** the system allows a ban only when the Moderator records evidence that the Maker organized the votes; the ban stops the account from signing in, voting and submitting, removes that launch from its day's results, and leaves the Maker's other listings in place; the Maker is told the ban and the reason by email and on their next visit and can appeal; an upheld appeal restores everything
>
> — `spec.md §5, AC-18, verbatim` · full text: [spec.md](../spec.md)

### AC-19 — cross-context

> **Given** a listing's pricing page now shows a different price than the listing
> **When** the scheduled price check runs
> **Then** the listing is marked as changed, showing the price found, the date it changed and the date of the last check, and the Maker is asked to update the listing
>
> — `spec.md §5, AC-19, verbatim` · full text: [spec.md](../spec.md)

### AC-22 — domain invariant

> **Given** a launch day was revealed less than 3 days ago
> **When** a Moderator proves that votes on it came from automation or organized voting
> **Then** the system re-scores the day, updates its ranks, and shows Visitors that the results were corrected and when; after 3 days the day is final and its awards are issued
>
> — `spec.md §5, AC-22, verbatim` · full text: [spec.md](../spec.md)

### AC-24 — happy path

> **Given** a Voter is signed in
> **When** the Voter reports a listing as spam or wrong, or reports a launch as getting organized votes, with a short reason
> **Then** the report goes to the Moderators' queue, the Voter is thanked, and the Voter is told the outcome once a Moderator decides (dismissed, listing fixed or removed, or a ban review opened)
>
> — `spec.md §5, AC-24, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] SCR-07: tabs All / Scheduled / Live / Past; row states Live, Scheduled (goes live 00:01 PT), Waiting for a Moderator, Not approved with reason and Fix it once, Revealed; price-changed Banner with the update ask; empty; loading — `src/app/routes/my-launches.tsx`
- [x] SCR-08: default (votes received, votes' worth not counted by group, rank, score, Get the badge), sealed (nothing about votes), corrected, pulled (link to SCR-14), public_only for a non-Maker, loading — `src/app/routes/my-results.tsx`
- [x] SCR-14: default (ban reason and appeal form), appeal_sent, appeal_open, notices list (rejection, price changed, report and appeal outcomes), empty — `src/app/routes/account-notice.tsx`
- [x] Never show which voter cast which vote or any rule; explain each reason group in plain words with `InfoTip`
- [x] Component tests for every state in the three tables

## Edge cases

| Case | Behaviour |
|---|---|
| Day not revealed yet | SCR-08 sealed: nothing about votes (AC-02) |
| Someone else opens the results | public rank and score only (AC-16) |
| Day corrected within the window | warning Banner with the date (AC-22) |
| Launch pulled by a ban | danger Banner linking to the notice (AC-18) |
| Appeal already waiting | info Banner; the form is replaced (`ban.appeal_open`) |
| Price changed on a listing | Banner asking the Maker to update (AC-19) |

## Definition of Done

- [x] component tests pass for every state of SCR-07, SCR-08 and SCR-14
- [x] no screen shows a per-vote reason or a rule (test)
- [x] only inventory components used; no inline design values
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
