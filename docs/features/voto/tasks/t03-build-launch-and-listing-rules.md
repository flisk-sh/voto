---
id: T3
title: "Build the launch calendar, launch rules and listing rules in the domain"
layer: "domain"
deps: ["T1"]
blocks: ["T5", "T6", "T11", "T12", "T14", "T16"]
acs: ["AC-07", "AC-08", "AC-09", "AC-20", "AC-23"]
files_hint: ["src/domain/launch/", "src/domain/listing/", "test/domain/launch/", "test/domain/listing/"]
owner: "odykyi"
estimate: "7h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T3 — Build the launch calendar, launch rules and listing rules in the domain

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T1 — Scaffold the Voto Worker, tooling, route table and error outcomes · **Blocks:** T5 — Build the vote rules and the moderation rules in the domain, T6 — Build the D1 repositories, snapshot cache and test fixtures, T11 — Build the submit, edit, move-day, review and relaunch endpoints, T12 — Build the one-link import, the badge image, badge verification and claim endpoints, T14 — Build the board, day results, launch results, listing and mentions read endpoints, T16 — Build the price check, mentions and badge re-check jobs · **Wave:** 2 (earliest wave this task can start in).
- **Lane:** own lane (`src/domain/launch/`, `src/domain/listing/` belong to this task alone).

## Why (user story)

> **As a** Maker
> **I want** to submit my product with its listing facts and pick a launch day
> **So that** it launches with honest buying information even if it has no source repo
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

Everything that decides whether a submission is valid, which day it launches, when it locks and what its price and offer look like, with no Cloudflare imports.

## Inlined context

> - Clarify decisions (2026-11-29): launch days are picked 2 to 60 days ahead and listings lock when live; Ranker stars freeze at the start of the launch day.
>
> — `spec.md §1, Clarify decisions, launch day and lock, abridged` · full text: [spec.md](../spec.md)

> | Time | Every rule uses the Pacific Time calendar day (America/Los_Angeles, daylight saving included); shown with the reader's local time beside it | `domain/launch` |
>
> — `sad.md §8, Time, verbatim` · full text: [sad.md](../sad.md)

> | IDs | Sortable time-based ids made in the app; product identity is the normalized website host, or the app store page when there is no website | here |
>
> — `sad.md §8, IDs, verbatim` · full text: [sad.md](../sad.md)

> │   ├── launch/     launch day, PT calendar, listing lock, one-launch rule
> │   ├── listing/    listing facts, price check state, claims
>
> — `sad.md §5, Internal decomposition, domain/launch and domain/listing, verbatim` · full text: [sad.md](../sad.md)

> ```text
> # M=user Maker, UI=ui, S=service, D=data-store catalog
>     S->>S: validates fields and launch day 2 to 60 days ahead
>     alt invalid fields or launch day out of range
>         S-->>UI: names each field to fix and why
>     else valid
>         S->>D: looks up the product by website host or app store page
>         D-->>S: existing listing or none
>         alt already launched or waiting
>             S-->>UI: blocked, a product launches once, offer relaunch request
>         else unclaimed listing exists
>             S-->>UI: send the Maker to claim it
>         else new product
>             S->>S: runs the automatic spam check
>             S->>D: saves listing and launch, Maker as owner
>             alt flagged by spam check
>                 S-->>UI: waiting for a Moderator, will not go live until approved
>             else clean
>                 S-->>UI: scheduled, goes live at 00:01 PT on the day
>             end
>         end
>     end
>     opt Maker edits later
>         S->>D: reads launch state and day
>         alt launch is live today
>             S-->>UI: listing locked, only listing facts can change
>         else moving the launch day less than 2 days before
>             S-->>UI: blocked, the day can move until 2 days before
>         else allowed
>             S->>D: saves the change
>             S-->>UI: saved
>         end
>     end
> ```
>
> — `sad.md §6, «US-03: Launch any product, submit and edit branches», abridged` · full text: [sad.md](../sad.md)

> ```text
> # T=scheduler, S=service, X=external-system pricing page, AI=external-system price reader, D=data-store catalog, E=external-system email
>         S->>D: compares with the listing and saves the check
>         alt price differs
>             S->>D: marks the listing changed with the price found
>     else 2 failed reads
>         S->>D: marks the listing price not checked
>     Note over T,S: Expired launch offers are hidden when a listing renders, no job needed
> ```
>
> — `sad.md §6, «US-07: Weekly price check, state changes», abridged` · full text: [sad.md](../sad.md)

> ```text
> # U=user, UI=ui, S=service, X=external-system product site, D=data-store catalog
>         S->>D: saves a claim code for this person and listing
>         alt badge or code found
>             S->>D: makes the person the listing's Maker
>         else not found
> ```
>
> — `sad.md §6, «US-11: Claim a listing, claim states», abridged` · full text: [sad.md](../sad.md)

> - [x] What happens to a flagged launch a Moderator approves after 00:01 PT on its launch day? Default now: it moves to the next launch day the Maker picks. — owner: odykyi, due: before sdd:clarify
>
> — `spec.md §8, OQ flagged after 00:01, verbatim` · full text: [spec.md](../spec.md)

> | Price check cadence | every listing with a pricing page checked at least every 7 days, per plan and currency; after 2 failed reads the listing shows "price not checked" | price-check log |
>
> — `spec.md §6, NFR Price check cadence, verbatim` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. The validation messages must name each field and why, as `validation.failed` `details.fields` (the shape is built in T11).

## Acceptance criteria

### AC-07 — happy path

> **Given** a Voter is signed in
> **When** the Voter submits a product with a name, tagline, website, category, kind, platforms, pricing model and a launch day from 2 to 60 days ahead
> **Then** the system creates the listing, makes the Voter its Maker, confirms the launch day, and says the launch goes live at 00:01 Pacific Time that day
>
> — `spec.md §5, AC-07, verbatim` · full text: [spec.md](../spec.md)

### AC-08 — error

> **Given** a Voter is submitting a product
> **When** the Voter picks a paid pricing model but leaves the price empty, or gives a tagline longer than seventy characters, or gives a launch offer without an end date, or picks a launch day sooner than 2 days or later than 60 days ahead
> **Then** the system blocks the submission and names each field that needs fixing and why
>
> — `spec.md §5, AC-08, verbatim` · full text: [spec.md](../spec.md)

### AC-09 — domain invariant

> **Given** a product has already launched or is waiting to launch
> **When** any Maker, the same or another, submits a product with the same website or the same app store page
> **Then** the system blocks it, explains that a product launches once, and offers to ask a Moderator for a relaunch after a material change, or to claim the listing if it is unclaimed
>
> — `spec.md §5, AC-09, verbatim` · full text: [spec.md](../spec.md)

### AC-20 — domain invariant

> **Given** a listing has a launch offer whose end date has passed
> **When** a Visitor views the listing
> **Then** the launch offer is no longer shown as available
>
> — `spec.md §5, AC-20, verbatim` · full text: [spec.md](../spec.md)

### AC-23 — domain invariant

> **Given** a Maker's launch is live today
> **When** the Maker tries to change anything other than its listing facts, or to move its launch day
> **Then** the system blocks it and explains that the listing locked when the launch went live; the launch day itself could be moved until 2 days before
>
> — `spec.md §5, AC-23, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] PT calendar: `ptDay(ts)`, `liveAt(day)` = 00:01 PT, `voteLockAt(day)` = 22:00 PT, `dayEndsAt(day)` = 24:00 PT, week and month keys; tests across both daylight-saving changes — `src/domain/launch/calendar.ts`
- [x] `validLaunchDay(today, day)`: 2 to 60 days ahead inclusive; `canMoveDay(now, launch)`: allowed until 2 days before; `isLocked(launch)`: true when the launch state is live — `src/domain/launch/rules.ts`
- [x] `productKey(website_url, app_store_url)`: normalized website host, else the app store page — `src/domain/launch/product-key.ts`
- [x] `validateListing(input)` returns every failing field with a plain reason: name 1–60, tagline 1–70, paid model needs at least one plan with a price, offer needs an end date, offer text ≤140, category ≤40, refunds ≤200, platforms ≤10, plans ≤10, plan name 1–40, `amount_minor` ≥0, 3-letter currency, at least one of website or app store page — `src/domain/listing/validate.ts`
- [x] `offerVisible(listing, today)`: false once the PT end day has passed (AC-20) — `src/domain/listing/offer.ts`
- [x] Price state machine: `match` → `ok`, `changed` → `changed` with the day, a failed read increments `failed_price_reads`, the 2nd failure → `not_checked`, any good read resets it — `src/domain/listing/price.ts`
- [x] Claim state machine: `pending` → `claimed` or `expired`; a listing with `maker_id` NULL cannot launch or take votes — `src/domain/listing/claim.ts`

## Edge cases

| Case | Behaviour |
|---|---|
| Launch day 1 day ahead, or 61 days ahead | field `day` fails with the reason (AC-08) |
| Paid pricing model with no price; tagline of 71 characters; offer without an end date | each failing field is named in one result, not one at a time (AC-08) |
| Edit while the launch is live | only listing facts may change; day and launch state stay (AC-23, `listing.locked`) |
| Move the launch day less than 2 days before it | blocked (AC-23, `launch.day_move_closed`) |
| Offer end day is today in PT | still shown today, hidden from the next PT day (AC-20) |
| Dawn of a DST change | `liveAt`, `voteLockAt` and `dayEndsAt` stay at the PT wall-clock times 00:01, 22:00 and 24:00 |
| A Moderator approves a flagged launch after 00:01 PT on its day | open question (spec §8); default: the launch moves to the next day the Maker picks — implement as a named outcome, not a hard-coded date |

## Definition of Done

- [x] unit tests pass for calendar (including both DST changes), launch-day range, move rule, lock, product key, validation (one test per field limit) and offer expiry
- [x] price and claim state machines covered by tests, including the 2-failure rule
- [x] the domain imports nothing from Cloudflare or React (lint rule)
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
