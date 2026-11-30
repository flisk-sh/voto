---
id: T19
title: "Build the paste-link and listing form screens (SCR-05, SCR-06)"
layer: "ui"
deps: ["T11", "T12"]
blocks: ["T23"]
acs: ["AC-07", "AC-08", "AC-09", "AC-23", "AC-25", "AC-26"]
files_hint: ["src/app/routes/submit-link.tsx", "src/app/routes/submit-form.tsx", "test/app/submit.test.tsx"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T19 — Build the paste-link and listing form screens (SCR-05, SCR-06)

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T11 — Build the submit, edit, move-day, review and relaunch endpoints, T12 — Build the one-link import, the badge image, badge verification and claim endpoints · **Blocks:** T23 — Verify the seal end to end, the daily seal probe, and the load and CPU budget · **Wave:** 5 (earliest wave this task can start in).
- **Lane:** own lane (the three files named above).

## Why (user story)

> **As a** Maker
> **I want** to submit my product with its listing facts and pick a launch day
> **So that** it launches with honest buying information even if it has no source repo
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

> **As a** Maker
> **I want** to paste one link (my website, an app store page, a package page, a source repo or a Product Hunt page) and get a filled-in listing
> **So that** launching takes minutes and the listing facts start from what my product already publishes
>
> — `spec.md §4, US-08, verbatim` · full text: [spec.md](../spec.md)

A Maker pastes one link, checks the imported fields, fixes errors and picks a launch day, with the form locking correctly once the launch is live.

## Inlined context

> **SCR-05 — Submit: paste link**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Paste one link (website, app store, package, repo, Product Hunt) (AC-25) | FormLayout, Field / FieldStatus, TextInput, Button, Link (fill in by hand) |
> | importing | Reading the page | Spinner, Button (loading) |
> | invalid | Not a link (`validation.failed`) | FieldStatus (error), TextInput (error) |
> | unreadable | `import.unreadable` | N/A on this screen: shown as SCR-06 import_failed (AC-26) |
>
> — `screens.md §SCR-05, states, components, abridged` · full text: [screens.md](../screens.md)

> **SCR-06 — Submit: listing form**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Empty form, filled by hand | FormLayout, Field / FieldStatus, TextInput / TextArea, Selector, SegmentedControl, NumberInput, CheckboxList, DateInput, Button |
> | imported | Fields filled from the link, each marked "imported" as field help (AC-25) | FieldStatus, Thumbnail |
> | import_failed | Could not read the page; link kept as website (AC-26, `import.unreadable`) | Banner (warning) |
> | field_errors | Missing price on paid model, tagline > 70, offer without end date, day outside 2–60 days (AC-08, `validation.failed`) | FieldStatus (error), Banner (danger) |
> | already_launched | Same website / store page launched or waiting: offer relaunch request or claim (AC-09, `product.already_launched`) | Banner (danger), Button ×2 |
> | submitting | Submit in flight | Button (loading) |
> | live_edit | Launch is live: only listing facts editable, others disabled (AC-23, `listing.locked`) | Banner (info), TextInput (disabled) |
> | day_move_closed | Less than 2 days to the launch day (AC-23, `launch.day_move_closed`) | DateInput (disabled), FieldStatus |
> | price_update | Opened from a price-changed ask: price facts only (AC-19) | Banner (warning), NumberInput, Selector |
>
> — `screens.md §SCR-06, states, components, abridged` · full text: [screens.md](../screens.md)

**Reuse, do not invent:** build only from the Astryx components named in the tables above (`docs/design-system.md` inventory); register no new component.

> ```text
> # M=user Maker, UI=ui, S=service, X=external-system product page, AI=external-system price reader
>     M->>UI: pastes one link
>     alt page cannot be read or is not public
>         S-->>UI: could not read it, link kept as the website
>     else page read
>         opt a pricing page is found
>             opt no structured price
>             end
>         end
>         S-->>UI: filled fields, each marked imported
>     end
>     UI-->>M: listing form to check and finish (SCR-06)
> ```
>
> — `sad.md §6, «US-08: Import a product from one link, screen steps», abridged` · full text: [sad.md](../sad.md)

> - **Errors:** inline on the field (`Field` error) for forms; a `Banner` at the top of the page for page-level blocks (locked listing, vote lock, ban); a `Toast` only to confirm a finished action, never for an error that needs reading.
> - **Validation:** on submit, then live on each field once it has been touched; every error names the field and how to fix it.
>
> — `docs/design-system.md §Interaction & writing conventions, Validation, Errors, verbatim` · full text: [design-system.md](../../../design-system.md)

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

### AC-23 — domain invariant

> **Given** a Maker's launch is live today
> **When** the Maker tries to change anything other than its listing facts, or to move its launch day
> **Then** the system blocks it and explains that the listing locked when the launch went live; the launch day itself could be moved until 2 days before
>
> — `spec.md §5, AC-23, verbatim` · full text: [spec.md](../spec.md)

### AC-25 — happy path

> **Given** a Voter has a link to their product (a website, an app store page, a package page, a source repo or a Product Hunt page)
> **When** the Voter pastes it on the submit screen
> **Then** the form is filled with the name, tagline, logo, platforms and, where a pricing page can be read, the pricing model and price, each field marked as imported so the Maker can check and change it before submitting
>
> — `spec.md §5, AC-25, verbatim` · full text: [spec.md](../spec.md)

### AC-26 — error

> **Given** a Voter pastes a link Voto cannot read
> **When** the import runs
> **Then** the system says it could not read that page, keeps the link as the website, and lets the Voter fill the fields in by hand
>
> — `spec.md §5, AC-26, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] SCR-05: paste link with default, importing (Spinner in the button), invalid; the unreadable case continues to SCR-06 `import_failed` — `src/app/routes/submit-link.tsx`
- [x] SCR-06 states: default, imported (each field marked "imported" as field help), import_failed, field_errors (each field named), already_launched (relaunch request or claim), submitting, live_edit, day_move_closed, price_update — `src/app/routes/submit-form.tsx`
- [x] A Ranker redirect arrives prefilled with the repo-less product's link (AC-31 receiving side)
- [x] Validate on submit, then live per touched field; every error names the field and the fix
- [x] Component tests for every state in both tables

## Edge cases

| Case | Behaviour |
|---|---|
| Link cannot be read | "could not read that page" Banner; the link stays as the website; the form is filled by hand (AC-26) |
| Paid pricing model, empty price | price field error (AC-08) |
| Tagline over 70 characters, offer without an end date, day outside 2 to 60 days | each field named in one pass (AC-08) |
| Same site already launched | Banner with Ask for a relaunch and Claim it buttons (AC-09) |
| Launch is live | only listing facts editable, the rest disabled (AC-23) |
| Less than 2 days to the launch day | day input disabled with the reason (AC-23) |

## Definition of Done

- [x] component tests pass for every state in SCR-05 and SCR-06
- [x] imported fields are visibly marked and editable before submit (AC-25)
- [x] only inventory components used; no inline design values
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
