---
id: T21
title: "Build the launch badge and claim screens (SCR-09, SCR-10)"
layer: "ui"
deps: ["T12", "T14"]
blocks: ["T23"]
acs: ["AC-27", "AC-30"]
files_hint: ["src/app/routes/badge.tsx", "src/app/routes/claim.tsx", "test/app/badge.test.tsx", "test/app/claim.test.tsx"]
owner: "odykyi"
estimate: "5h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T21 — Build the launch badge and claim screens (SCR-09, SCR-10)

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T12 — Build the one-link import, the badge image, badge verification and claim endpoints, T14 — Build the board, day results, launch results, listing and mentions read endpoints · **Blocks:** T23 — Verify the seal end to end, the daily seal probe, and the load and CPU budget · **Wave:** 5 (earliest wave this task can start in).
- **Lane:** own lane (`src/app/routes/badge.tsx`, `src/app/routes/claim.tsx`).

## Why (user story)

> **As a** Maker
> **I want** a launch badge that says I am launching today and later shows my result and any awards
> **So that** my visitors can find and vote for my launch, and my result keeps working for me afterwards
>
> — `spec.md §4, US-09, verbatim` · full text: [spec.md](../spec.md)

> **As a** Maker
> **I want** to claim the unclaimed listing Voto made for my product
> **So that** I can correct it and launch it without starting over
>
> — `spec.md §4, US-11, verbatim` · full text: [spec.md](../spec.md)

A Maker copies the badge code, verifies it on their own site, and claims a seeded listing with the badge or a claim code.

## Inlined context

> **SCR-09 — Launch badge**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Badge code to copy + preview sealed / revealed (AC-27) | Card, TextArea (read-only code), Button (Copy), SegmentedControl (preview) |
> | verifying | Checking the product's site for the badge | Spinner, Button (loading) |
> | verified | Badge found: listing marked verified (AC-27) | Badge (success), Toast |
> | not_found | Badge not on the site yet (`badge.not_found`) | Banner (warning), Button (Try again) |
>
> — `screens.md §SCR-09, states, components, abridged` · full text: [screens.md](../screens.md)

> **SCR-10 — Claim listing**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | default | Instructions: place the badge or claim code on the site (AC-30) | FormLayout, TextInput (read-only code), Button |
> | checking | Checking the site | Spinner |
> | claimed | Proof found: account becomes Maker, go to SCR-06 | Banner (success), Button |
> | proof_missing | `claim.proof_missing` | Banner (warning), Button (Try again) |
> | already_claimed | `listing.already_claimed` | Banner (info) |
> | banned | `account.banned` — banned accounts cannot claim | Banner (danger), Link (to SCR-14) |
>
> — `screens.md §SCR-10, states, components, abridged` · full text: [screens.md](../screens.md)

> **EXT-01 — Maker's own website (launch badge)**
>
> | State | Trigger / condition | Components |
> |---|---|---|
> | sealed | Launch day, sealed: "Launching today on voto", links to SCR-03, no count or rank (AC-27) | Voto badge image (see note) |
> | revealed | After the reveal: rank and date (AC-27) | Voto badge image |
> | award | After the window, award earned: award and date (AC-27, AC-28) | Voto badge image |
> | error / empty | N/A: an image on someone else's page. An unknown listing returns `badge.not_found` to the badge endpoint, and the image shows nothing | — |
>
> — `screens.md §EXT-01, states, components, abridged` · full text: [screens.md](../screens.md)

**Reuse, do not invent:** build only from the Astryx components named in the tables above (`docs/design-system.md` inventory); register no new component.

> ```text
> # U=user, UI=ui, S=service, X=external-system product site, D=data-store catalog
>     alt tries to vote on or launch it unclaimed
>         U->>UI: taps vote or launch
>         UI-->>U: blocked, explains how to claim
>     else claims it
>         U->>UI: starts a claim (SCR-10), signs in if needed
>         UI->>S: give me a claim code
>         U->>UI: places badge or code on the site and asks to check
>         UI->>S: check claim
>         alt badge or code found
>             S-->>UI: claimed, continue to the listing form
>         else not found
>             S-->>UI: not found, how to fix
>         end
>     end
> ```
>
> — `sad.md §6, «US-11: Claim a listing, screen steps», abridged` · full text: [sad.md](../sad.md)

> ```text
> # M=user Maker, UI=ui, S=service, X=external-system maker site, D=data-store catalog, T=scheduler
>     M->>UI: asks to verify the badge (SCR-09)
>     UI->>S: verify badge
>     alt badge found
>         S-->>UI: verified
>     else not found
>         S-->>UI: not found yet, try again
>     end
>     alt day sealed
>     else revealed
>     end
> ```
>
> — `sad.md §6, «US-09: Launch badge and awards, verify screen steps», abridged` · full text: [sad.md](../sad.md)

> - **Errors:** inline on the field (`Field` error) for forms; a `Banner` at the top of the page for page-level blocks (locked listing, vote lock, ban); a `Toast` only to confirm a finished action, never for an error that needs reading.
> - **Loading:** `Skeleton` in the shape of the content for pages and lists; `Spinner` only inside a button or a running check (import, claim, verify).
> - **Microcopy tone:** plain, short, sentence case, no hype words; say what happens and when, in Pacific Time with the reader's local time beside it.
>
> — `docs/design-system.md §Interaction & writing conventions, Errors, Loading, Microcopy tone, verbatim` · full text: [design-system.md](../../../design-system.md)

> - Hijacking a seeded listing: claim needs the badge or a claim code on the product's own website.
>
> — `spec.md §6.1, abuse case, hijack, verbatim` · full text: [spec.md](../spec.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface. The screen calls its loaders and actions into the API modules named in "Blocked by"; it adds no endpoint.

## Acceptance criteria

### AC-27 — cross-context

> **Given** a Maker placed the Voto launch badge on their website
> **When** someone views that website on the launch day and after the reveal
> **Then** while sealed the badge says the product is launching on Voto today and links to the listing, without any count or rank; after the reveal it shows the final rank and date, and later any award earned; the listing is marked verified because the badge is on the product's own site
>
> — `spec.md §5, AC-27, verbatim` · full text: [spec.md](../spec.md)

### AC-30 — authorization

> **Given** Voto made an unclaimed listing for a product
> **When** a Voter tries to launch it or edit it without proving they run the product's website
> **Then** the system blocks it and explains how to claim it by placing the Voto badge or a claim code on that website; until claimed the listing can be viewed but never launches and never takes votes
>
> — `spec.md §5, AC-30, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] SCR-09: badge code to copy (read-only `TextArea` + Copy), preview toggle sealed / revealed, verifying (Spinner), verified (success Badge + Toast), not_found (warning Banner + Try again) — `src/app/routes/badge.tsx`
- [x] SCR-10: claim instructions with the read-only claim code, checking, claimed (go to SCR-06), proof_missing, already_claimed, banned (link to SCR-14) — `src/app/routes/claim.tsx`
- [x] The badge image itself is served by T12 at `/badge/{listing_id}.svg`; this task only previews it
- [x] Component tests for every state

## Edge cases

| Case | Behaviour |
|---|---|
| Badge not on the site yet | warning Banner with Try again; listing stays unverified |
| Claim without proof | proof_missing Banner with how to fix (AC-30) |
| Listing already claimed | info Banner; nothing to do |
| Banned account | cannot claim; link to the account notice |

## Definition of Done

- [x] component tests pass for every state of SCR-09 and SCR-10
- [x] preview shows no count or rank in the sealed state (AC-27)
- [x] only inventory components used; no inline design values
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
