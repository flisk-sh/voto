---
id: T18
title: "Build the listing page and the report dialog (SCR-03, SCR-11)"
layer: "ui"
deps: ["T10", "T11", "T13", "T14"]
blocks: ["T23"]
acs: ["AC-03", "AC-04", "AC-10", "AC-19", "AC-20", "AC-24", "AC-29", "AC-30"]
files_hint: ["src/app/routes/listing.tsx", "src/app/components/report-dialog.tsx", "test/app/listing.test.tsx", "test/app/report-dialog.test.tsx"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T18 — Build the listing page and the report dialog (SCR-03, SCR-11)

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T10 — Build the session, notice and vote endpoints, T11 — Build the submit, edit, move-day, review and relaunch endpoints, T13 — Build the report, appeal, case, vote-detail, ban and correction endpoints, T14 — Build the board, day results, launch results, listing and mentions read endpoints · **Blocks:** T23 — Verify the seal end to end, the daily seal probe, and the load and CPU budget · **Wave:** 7 (earliest wave this task can start in).
- **Lane:** own lane (`src/app/routes/listing.tsx`, `src/app/components/report-dialog.tsx`).

## Why (user story)

> **As a** Voter
> **I want** to vote for any of today's launches and take a vote back until the vote lock
> **So that** I can support products I like and change my mind
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

> **As a** Voter
> **I want** to report a listing that is spam or wrong, or a launch I believe is getting organized votes
> **So that** Moderators can act on it
>
> — `spec.md §4, US-12, verbatim` · full text: [spec.md](../spec.md)

The page a Visitor reads before voting: facts, price state, frozen stars, mentions, the vote button in every state, the unclaimed notice, and the report dialog.

## Inlined context

> **SCR-03 — Listing**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Sealed launch, signed-in Voter, not voted; price checked; Ranker stars frozen at 00:01 PT (AC-10, AC-19) | Layout, Heading, Thumbnail, MetadataList, Timestamp, Badge, ToggleButton, Card, Avatar, List / Item, Link, Button (Report) |
> | voted | Vote just cast: Sealed, "opens with all others after the day ends" (AC-03); own launch looks the same (AC-03b) | ToggleButton (on), Banner (info) |
> | already_voted | Second vote attempt: shows already voted + Take back (AC-04, `vote.already_voted`) | Banner (info), Button (Take my vote back) |
> | locked | After 22:00 PT (AC-05, `vote.locked`) | Banner (warning), ToggleButton (disabled) |
> | revealed | Day revealed: rank + score shown | Badge, Text |
> | price_changed | Price check found a different price: price found, change date, last check (AC-19) | Badge (warning), MetadataList, Timestamp |
> | price_not_checked | 2 failed reads of the pricing page | Badge (neutral), Tooltip / InfoTip |
> | offer_ended | Launch offer end date passed: offer hidden (AC-20) | MetadataList |
> | no_mentions | No outside mentions yet (AC-29) | EmptyState |
> | unclaimed | Voto-made listing: no vote, Claim this listing (AC-30, `listing.unclaimed`) | Banner (info), Button |
> | loading | Listing request in flight | Skeleton |
> | not_found | `resource.not_found` | EmptyState, Button |
>
> — `screens.md §SCR-03, states, components, abridged` · full text: [screens.md](../screens.md)

> **SCR-11 — Report dialog**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Pick reason (spam / wrong facts / organized votes) + short note (AC-24) | Dialog, RadioList, TextArea, Field / FieldStatus, Button ×2, IconButton (close) |
> | field_errors | No reason picked or note empty (`validation.failed`) | FieldStatus (error), TextArea (error) |
> | sending | Report in flight | Button (loading) |
> | thanks | Sent: thanks, outcome promised (AC-24) | Toast, Text, Button |
> | signed_out | `auth.required` | N/A on this screen: Report opens SCR-04 first |
>
> — `screens.md §SCR-11, states, components, abridged` · full text: [screens.md](../screens.md)

**Reuse, do not invent:** build only from the Astryx components named in the tables above (`docs/design-system.md` inventory); register no new component.

> ```text
> # U=user, UI=ui, S=service, D=data-store catalog
>     U->>UI: opens the report dialog on a listing (SCR-11)
>     alt not signed in
>         UI-->>U: asks to sign in first
>     else signed in
>         U->>UI: picks spam, wrong, or organized votes, and a reason
>     end
> ```
>
> — `sad.md §6, «US-12: Report a problem, screen steps», abridged` · full text: [sad.md](../sad.md)

> - **Errors:** inline on the field (`Field` error) for forms; a `Banner` at the top of the page for page-level blocks (locked listing, vote lock, ban); a `Toast` only to confirm a finished action, never for an error that needs reading.
> - **Sealed state:** never show a count, rank, star change or anything that moves during a sealed day; the lock icon plus "Sealed" is the only vote state shown.
>
> — `docs/design-system.md §Interaction & writing conventions, Sealed state, Errors, verbatim` · full text: [design-system.md](../../../design-system.md)

> - Injection through listing text or links: all Maker text shown as plain text; links shown with their real destination.
>
> — `spec.md §6.1, abuse case, injection, verbatim` · full text: [spec.md](../spec.md)

> - [x] Should a Voter see their own vote trust? Default now: no, it would teach the trust rules. — owner: odykyi, due: before sdd:screens
>
> — `spec.md §8, OQ vote trust, verbatim` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. The screen calls its loaders and actions into the API modules named in "Blocked by"; it adds no endpoint.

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

### AC-10 — cross-context

> **Given** a Maker names a source repo that Flisk Ranker tracks
> **When** the listing is shown
> **Then** the listing shows the repo's total Ranker stars as they stood at 00:01 PT on the launch day, unchanged until the reveal, and the launch's score and rank are the same as they would be without the repo
>
> — `spec.md §5, AC-10, verbatim` · full text: [spec.md](../spec.md)

### AC-19 — cross-context

> **Given** a listing's pricing page now shows a different price than the listing
> **When** the scheduled price check runs
> **Then** the listing is marked as changed, showing the price found, the date it changed and the date of the last check, and the Maker is asked to update the listing
>
> — `spec.md §5, AC-19, verbatim` · full text: [spec.md](../spec.md)

### AC-20 — domain invariant

> **Given** a listing has a launch offer whose end date has passed
> **When** a Visitor views the listing
> **Then** the launch offer is no longer shown as available
>
> — `spec.md §5, AC-20, verbatim` · full text: [spec.md](../spec.md)

### AC-24 — happy path

> **Given** a Voter is signed in
> **When** the Voter reports a listing as spam or wrong, or reports a launch as getting organized votes, with a short reason
> **Then** the report goes to the Moderators' queue, the Voter is thanked, and the Voter is told the outcome once a Moderator decides (dismissed, listing fixed or removed, or a ban review opened)
>
> — `spec.md §5, AC-24, verbatim` · full text: [spec.md](../spec.md)

### AC-29 — cross-context

> **Given** public posts on outside discussion sites mention a product's name or website
> **When** a Visitor opens the product's listing
> **Then** the listing shows the most recent mentions with their source, author, date and a link to the original post, and they have no effect on score or rank
>
> — `spec.md §5, AC-29, verbatim` · full text: [spec.md](../spec.md)

### AC-30 — authorization

> **Given** Voto made an unclaimed listing for a product
> **When** a Voter tries to launch it or edit it without proving they run the product's website
> **Then** the system blocks it and explains how to claim it by placing the Voto badge or a claim code on that website; until claimed the listing can be viewed but never launches and never takes votes
>
> — `spec.md §5, AC-30, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] SCR-03 states: default, voted, already_voted (Take my vote back), locked, revealed (rank and score), price_changed, price_not_checked, offer_ended, no_mentions, unclaimed (Claim this listing, no vote), loading, not_found — `src/app/routes/listing.tsx`
- [x] Show the source repo's Ranker stars "at 00:01 PT" with the frozen value; show price "checked <date>" with `Timestamp`; hide an ended offer
- [x] Maker text rendered as plain text; links show their real destination (injection abuse case)
- [x] SCR-11 report dialog (reason, note, sending, thanks Toast, field errors); a signed-out Voter is sent to SCR-04 first — `src/app/components/report-dialog.tsx`
- [x] Component tests with fake loaders for every state in both tables

## Edge cases

| Case | Behaviour |
|---|---|
| Second vote attempt | already_voted state with Take my vote back (AC-04) |
| Own launch voted by the Maker | looks the same as any vote (AC-03b) |
| Unclaimed listing | Banner explains how to claim; no vote button action (AC-30) |
| Price page differs | Badge warning with the price found, change date and last check (AC-19) |
| Note empty or no reason picked in the report | field errors; nothing sent |
| Voter's own vote trust | not shown anywhere (open question default: no) |

## Definition of Done

- [x] component tests pass for every state of SCR-03 and SCR-11
- [x] ended offers and unclaimed votes behave as in AC-20 and AC-30 (tests)
- [x] only inventory components used; no inline design values
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
