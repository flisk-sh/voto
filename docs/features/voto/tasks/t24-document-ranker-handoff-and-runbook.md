---
id: T24
title: "Document the Ranker hand-over, the rollout order and the operator runbook"
layer: "docs"
deps: ["T23"]
blocks: []
acs: ["AC-31"]
files_hint: ["docs/ranker-handoff.md", "docs/runbook.md"]
owner: "odykyi"
estimate: "3h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T24 — Document the Ranker hand-over, the rollout order and the operator runbook

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T23 — Verify the seal end to end, the daily seal probe, and the load and CPU budget · **Blocks:** none (last in its branch) · **Wave:** 9 (earliest wave this task can start in).
- **Lane:** own lane (two new documents).

## Why (user story)

> **As a** Maker
> **I want** to submit my product with its listing facts and pick a launch day
> **So that** it launches with honest buying information even if it has no source repo
>
> — `spec.md §4, US-03, verbatim` · full text: [spec.md](../spec.md)

Writes down the part of "launch any product" that lives in the Ranker repo, and the order in which Voto and Ranker go live.

## Inlined context

> **Chosen:** Seed from Ranker only. Order: Voto live, seed imported and checked, then Ranker drops website-only products and links each to its Voto listing.
>
> — `adr/0013-seed-voto-from-rankers-website-only-products-and-make-ranker-repo-only.md §Decision outcome, ADR-0013, verbatim` · full text: [0013-seed-voto-from-rankers-website-only-products-and-make-ranker-repo-only.md](../adr/0013-seed-voto-from-rankers-website-only-products-and-make-ranker-repo-only.md)

> **Chosen:** Add Google to login.flisk.si. One shared, already reviewed login; Voto only checks the signed token and keeps a session cookie.
>
> — `adr/0007-sign-in-through-login-flisk-si-with-google-added.md §Decision outcome, ADR-0007, verbatim` · full text: [0007-sign-in-through-login-flisk-si-with-google-added.md](../adr/0007-sign-in-through-login-flisk-si-with-google-added.md)

> | Login token must carry provider account age, a change in the login repo | Medium | Ship together with the Google change; until then trust uses Voto activity only | odykyi |
>
> — `sad.md §11, RISK login token, verbatim` · full text: [sad.md](../sad.md)

> - Deviation from spec AC-06, accepted by owner: Voto may launch with GitHub sign-in only until Google lands in login.flisk.si.
>
> — `sad.md §11, accepted debt, AC-06, verbatim` · full text: [sad.md](../sad.md)

> | Making Ranker repo-only before Voto is live strands website-only products | Medium | Order in ADR-0013: Voto live and seeded first, then Ranker change | odykyi |
>
> — `sad.md §11, RISK Ranker order, verbatim` · full text: [sad.md](../sad.md)

> - Cloudflare Workers, **free plan only** (owner decision 2026-11-29). Limits to design for, to be re-checked against Cloudflare's current published limits before `tasks`: 100,000 Worker requests per day, 10 ms CPU per request, 50 outside calls per request, a small number of cron triggers per account (shared with Ranker and other Flisk Workers).
>
> — `sad.md §2, Technical constraints, verbatim` · full text: [sad.md](../sad.md)

> **Alerts and thresholds the runbook must carry:** reveal not finished 15 minutes after 24:00 PT; requests over 80,000 by 18:00 PT; D1 reads over 4 million in a day. Above 80,000 requests a day on 3 days in a row, or CPU over 10 ms p95: move more pages to static snapshots, cut client polling, shed mentions and badge re-checks first.
>
> — `sad.md §7, Monitoring, Scaling thresholds, abridged` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-31 — cross-context

> **Given** someone submits a product with no GitHub repo to Flisk Ranker
> **When** the submission is made
> **Then** Ranker does not list it and points them to launching it on Voto instead, with the link carried over
>
> — `spec.md §5, AC-31, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] `docs/ranker-handoff.md`: what the Ranker repo must change (keep only GitHub repos; a submission with no repo points to Voto with the link carried over to the submit screen; link each website-only product to its Voto listing), in the order Voto live → seed imported and checked → Ranker change (ADR-0013)
- [x] `docs/runbook.md`: secrets and where their encrypted copy lives, cron trigger, alert meanings and first response, the 80,000-request thresholds, how to re-arm a reveal, how to correct a day, how a Google sign-in gap is handled (GitHub-only launch is allowed)
- [x] Link both from the README

## Edge cases

| Case | Behaviour |
|---|---|
| Voto not live or seed unchecked when the Ranker change is ready | the handoff says do not ship the Ranker change |
| Google not ready in the login repo | launch with GitHub only; the runbook lists the follow-up |
| Ranker submission with no repo | user is pointed to Voto with the link carried over (AC-31) |

## Definition of Done

- [x] both documents exist and name the order Voto live, seed checked, then Ranker change
- [x] the Ranker-side behaviour of AC-31 is stated as acceptance for the Ranker repo (it cannot be tested here)
- [x] every Hard Rule inlined above still holds (no paid service in the runbook)
- [x] lint + typecheck clean
