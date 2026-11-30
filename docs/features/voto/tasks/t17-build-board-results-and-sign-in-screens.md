---
id: T17
title: "Build the board, day results and sign-in screens (SCR-01, SCR-02, SCR-04)"
layer: "ui"
deps: ["T10", "T14"]
blocks: ["T23"]
acs: ["AC-01", "AC-02", "AC-03", "AC-05", "AC-06", "AC-12"]
files_hint: ["src/app/routes/board.tsx", "src/app/routes/results.tsx", "src/app/routes/sign-in.tsx", "src/app/components/launch-row.tsx", "src/app/components/vote-button.tsx", "src/app/lib/shuffle.ts", "test/app/board.test.tsx", "test/app/results.test.tsx"]
owner: "odykyi"
estimate: "8h"
context_budget: "L"   # justified: three screens with 18 states are inlined from the manifest; they share the vote button and the seal rule
status: "done"
step: "COMMIT"
---

# T17 — Build the board, day results and sign-in screens (SCR-01, SCR-02, SCR-04)

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T10 — Build the session, notice and vote endpoints, T14 — Build the board, day results, launch results, listing and mentions read endpoints · **Blocks:** T23 — Verify the seal end to end, the daily seal probe, and the load and CPU budget · **Wave:** 6 (earliest wave this task can start in).
- **Lane:** own lane (route and component files named above).

## Why (user story)

> **As a** Visitor
> **I want** to see today's launches with their listing facts but without counts or ranks
> **So that** I judge products on what they are, not on who is winning
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

> **As a** Voter
> **I want** to vote for any of today's launches and take a vote back until the vote lock
> **So that** I can support products I like and change my mind
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

What a Visitor sees: a board with no counts or ranks shuffled per person, a vote button that can only say Vote or Sealed, revealed day results, and the sign-in that sends them back to what they were doing.

## Inlined context

> **SCR-01 — Today's board**
>
> | State | Trigger / condition | Components (from the inventory) |
> |---|---|---|
> | default | Day sealed, launches live; shuffled per Visitor, no counts, no ranks (AC-01, AC-02) | AppShell, TopNav, SegmentedControl, List / Item, ClickableCard, Thumbnail, Badge, ToggleButton, Card |
> | loading | Board request in flight | Skeleton |
> | empty | Before the first launch day, or no launches today (ux-flows US-01) | EmptyState, Button |
> | voted | Voter has voted on some rows: button on = Sealed, Toast "Vote sealed" (AC-03) | ToggleButton, Toast |
> | locked | After 22:00 PT: vote buttons disabled, Banner says votes locked (AC-05, `vote.locked`) | Banner, ToggleButton (disabled) |
> | signed_out | Visitor taps Vote → goes to SCR-04 (AC-06, `auth.required`) | TopNav (signed out), Button |
> | error | Board failed to load | Banner (danger), Button (Try again) |
>
> — `screens.md §SCR-01, states, components, abridged` · full text: [screens.md](../screens.md)

> **SCR-02 — Day results**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Revealed, still inside the 3-day correction window: ranks + whole-number scores, "may still be corrected" note (AC-12) | List / Item, Thumbnail, Badge, Banner (info), Button (Previous day / Today) |
> | corrected | Moderator re-scored the day: Banner with the correction date (AC-22) | Banner (warning), Timestamp |
> | final | Past the window: final ranks + award badges (AC-22, AC-28) | Badge, List / Item |
> | loading | Results request in flight | Skeleton |
> | empty | Day had no launches | EmptyState |
> | error | `day.sealed` — the day is not revealed yet → redirect to SCR-01 | N/A on this screen: handled as the redirect to SCR-01 default |
>
> — `screens.md §SCR-02, states, components, abridged` · full text: [screens.md](../screens.md)

> **SCR-04 — Sign-in**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Action needed an account: GitHub or Google via the shared Flisk login (AC-06) | Card, Heading, Button ×2, Text |
> | redirecting | Sent to the provider | Spinner, Button (loading) |
> | error | Sign-in failed or was cancelled (`auth.invalid_token`) | Banner (danger), Button |
> | banned | `account.banned` after sign-in | N/A on this screen: goes to SCR-14 default |
>
> — `screens.md §SCR-04, states, components, abridged` · full text: [screens.md](../screens.md)

**Reuse, do not invent:** build only from the Astryx components named in the tables above (`docs/design-system.md` inventory); register no new component.

> **Chosen:** One cached page shuffled in the browser. Every person gets the same bytes from cache; the order is computed locally from a seed.
>
> — `adr/0004-serve-one-cached-board-page-and-shuffle-it-in-the-browser.md §Decision outcome, ADR-0004, verbatim` · full text: [0004-serve-one-cached-board-page-and-shuffle-it-in-the-browser.md](../adr/0004-serve-one-cached-board-page-and-shuffle-it-in-the-browser.md)

> ```text
> # U=user, UI=ui, S=service, D=data-store catalog
>     alt snapshot cached for today and sealed state
>     else no snapshot yet
>     end
>     UI->>UI: orders launches with a seed from the person and the day
>     UI-->>U: shows the shuffled board, a Maker sees the same view
>     alt no launches yet
>         UI-->>U: shows when the next launch day starts
>     end
> ```
>
> — `sad.md §6, «US-01: Browse today's sealed board, browser steps», abridged` · full text: [sad.md](../sad.md)

> ```text
> # U=user, UI=ui, S=service, X=external-system browser check, V=data-store day votes
>     U->>UI: taps Vote
>     alt not signed in
>         UI-->>U: sends to sign-in, then back to finish the vote
>     else signed in
>         UI->>S: cast vote with browser check token
>         alt after the 22:00 PT vote lock
>         else already voted for this launch
>         else first vote
>         end
>     end
>     opt Voter takes the vote back before the lock
>         U->>UI: taps take back
>         UI->>S: take back vote
>     end
> ```
>
> — `sad.md §6, «US-02: Cast and take back a vote, screen steps», abridged` · full text: [sad.md](../sad.md)

> - **Errors:** inline on the field (`Field` error) for forms; a `Banner` at the top of the page for page-level blocks (locked listing, vote lock, ban); a `Toast` only to confirm a finished action, never for an error that needs reading.
> - **Empty states:** `EmptyState` with one plain sentence on what will appear and when, plus at most one action.
> - **Sealed state:** never show a count, rank, star change or anything that moves during a sealed day; the lock icon plus "Sealed" is the only vote state shown.
>
> — `docs/design-system.md §Interaction & writing conventions, Sealed state, Errors, Empty states, verbatim` · full text: [design-system.md](../../../design-system.md)

> - Deviation from spec AC-01, accepted by owner: a browser that runs no scripts sees one fixed daily order, the same for everyone.
>
> — `sad.md §11, accepted debt, AC-01, verbatim` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. The screen calls its loaders and actions into the API modules named in "Blocked by"; it adds no endpoint.

## Acceptance criteria

### AC-01 — happy path

> **Given** a launch day is sealed and has several launches
> **When** a Visitor opens the board
> **Then** the Visitor sees every launch with its name, tagline, price summary, platforms and category, sees no vote count and no rank anywhere, and sees the launches in an order shuffled for that Visitor
>
> — `spec.md §5, AC-01, verbatim` · full text: [spec.md](../spec.md)

### AC-02 — domain invariant

> **Given** a Maker is signed in and their product is launching today
> **When** the Maker opens their own listing or the board while the day is sealed
> **Then** the Maker sees no vote count and no rank for their launch or any other, exactly as other Voters do
>
> — `spec.md §5, AC-02, verbatim` · full text: [spec.md](../spec.md)

### AC-03 — happy path

> **Given** a Voter is signed in and a launch is live today before the vote lock
> **When** the Voter votes for it
> **Then** the system records the vote, marks the launch as voted by this Voter, and tells the Voter that the vote opens with all others after the day ends
>
> — `spec.md §5, AC-03, verbatim` · full text: [spec.md](../spec.md)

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

### AC-12 — happy path

> **Given** a launch day has ended and its reveal has run
> **When** a Visitor opens that day's results
> **Then** the Visitor sees every launch in order of score with its rank and its score as a whole number, and sees no raw vote count and no count of not-counted votes for any product
>
> — `spec.md §5, AC-12, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] SCR-01: board route with a loader that reads the cached board; browser shuffle seeded from a stable per-person id plus the day, same order all day for one person; no JavaScript → the fixed daily order — `src/app/routes/board.tsx`, `src/app/lib/shuffle.ts`
- [x] `VoteButton` as a composition of `ToggleButton` (off = Vote, on = Sealed, disabled = locked after 22:00 PT); Toast "Vote sealed" on success; take-back through a confirm `Dialog` near the lock — `src/app/components/vote-button.tsx`
- [x] Board states: default, loading, empty (shows when the next launch day starts), voted, locked, signed_out (Vote sends to SCR-04 and back), error — `src/app/routes/board.tsx`
- [x] SCR-02: results route; default (within the window, "may still be corrected"), corrected (warning Banner with date), final (award badges), loading, empty; a sealed day redirects to the board — `src/app/routes/results.tsx`
- [x] SCR-04: sign-in with GitHub and Google through the shared Flisk login (default, redirecting, error); a banned account goes to SCR-14 — `src/app/routes/sign-in.tsx`
- [x] Phone layout below 640 px: `MobileNav`, rows wrap, side column stacks under the main column
- [x] Component tests with fake loaders for every state; a test that no rendered text on a sealed day contains a number that is a count or rank

## Edge cases

| Case | Behaviour |
|---|---|
| Sealed day, Voter looks at own launch | no count or rank; same view as everyone (AC-02) |
| Voter taps Vote after 22:00 PT | button disabled with the lock Banner (AC-05) |
| Signed-out Visitor taps Vote | goes to sign-in, comes back, finishes the vote (AC-06) |
| Scripts blocked | one fixed daily order, same for everyone (accepted deviation from AC-01) |
| Results for a sealed day | redirect to today's board |
| Board request fails | danger Banner with Try again |

## Definition of Done

- [x] component tests pass for every state in the three tables above
- [x] no sealed-day render contains a count or a rank (test)
- [x] phone and desktop layouts checked at 375 and 1280 px
- [x] only Astryx components from the inventory are used; no inline colors, spacing or fonts
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
