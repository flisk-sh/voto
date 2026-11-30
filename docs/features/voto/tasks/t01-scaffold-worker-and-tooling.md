---
id: T1
title: "Scaffold the Voto Worker, tooling, route table and error outcomes"
layer: "wiring"
deps: []
blocks: ["T2", "T3", "T4", "T8"]
acs: []
files_hint: ["package.json", "wrangler.toml", "tsconfig.json", ".spectral.yaml", ".github/workflows/", "src/worker.ts", "src/app/", "src/api/", "src/jobs/", "src/adapters/", "src/domain/errors.ts", "test/"]
owner: "odykyi"
estimate: "6h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T1 — Scaffold the Voto Worker, tooling, route table and error outcomes

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** none · **Blocks:** T2 — Promote the 14 staged catalog migrations to the live D1 tree, T3 — Build the launch calendar, launch rules and listing rules in the domain, T4 — Build trust scoring, not-counted grouping and ranking in the domain, T8 — Build the guarded fetcher, login, Turnstile, mail and price-reader adapters · **Wave:** 1 (earliest wave this task can start in).
- **Lane:** own lane (first task; `files_hint` shared with no one yet, every later task only adds files inside the modules created here).

## Why (user story)

> **As a** Visitor
> **I want** to see today's launches with their listing facts but without counts or ranks
> **So that** I judge products on what they are, not on who is winning
>
> — `spec.md §4, US-01, verbatim` · full text: [spec.md](../spec.md)

Creates the empty, runnable Worker every other task fills in, so no later task edits a shared file.

## Inlined context

> - Cloudflare Workers, **free plan only** (owner decision 2026-11-29). Limits to design for, to be re-checked against Cloudflare's current published limits before `tasks`: 100,000 Worker requests per day, 10 ms CPU per request, 50 outside calls per request, a small number of cron triggers per account (shared with Ranker and other Flisk Workers).
>
> — `sad.md §2, Technical constraints, verbatim` · full text: [sad.md](../sad.md)

> **Chosen:** One Worker on the free plan. One deploy and one domain; a split adds a second deploy without lifting any free limit.
>
> — `adr/0001-run-voto-as-one-cloudflare-worker-on-the-free-plan.md §Decision outcome, ADR-0001, verbatim` · full text: [0001-run-voto-as-one-cloudflare-worker-on-the-free-plan.md](../adr/0001-run-voto-as-one-cloudflare-worker-on-the-free-plan.md)

> **Chosen:** Server-rendered React with React Router 7. It gives fast first views and real link previews while using Astryx as designed.
>
> — `adr/0002-render-pages-on-the-server-with-react-19-react-router-7-and-astryx.md §Decision outcome, ADR-0002, verbatim` · full text: [0002-render-pages-on-the-server-with-react-19-react-router-7-and-astryx.md](../adr/0002-render-pages-on-the-server-with-react-19-react-router-7-and-astryx.md)

> **Chosen:** One dispatcher every 5 minutes. It fits the account's trigger budget and keeps every run under the outside-call limit. The reveal itself runs in each day's Durable Object alarm (ADR-0003); the dispatcher only checks it finished and drops sealed snapshots.
>
> — `adr/0009-run-all-timed-work-from-one-cron-dispatcher-in-small-batches.md §Decision outcome, ADR-0009, verbatim` · full text: [0009-run-all-timed-work-from-one-cron-dispatcher-in-small-batches.md](../adr/0009-run-all-timed-work-from-one-cron-dispatcher-in-small-batches.md)

> **Target layout** (the module tree to create, empty modules allowed):
>
> ```text
> src/
> ├── app/            React Router 7 routes, loaders, actions; Astryx UI with theme-voto
> ├── api/            vote, submit, claim, report, moderation actions (server side)
> ├── domain/
> │   ├── launch/     launch day, PT calendar, listing lock, one-launch rule
> │   ├── vote/       cast, take back, vote lock, self-vote
> │   ├── trust/      signals, trust scoring, not-counted grouping (rules injected)
> │   ├── listing/    listing facts, price check state, claims
> │   └── moderation/ queue, cases, bans, appeals, corrections
> ├── adapters/
> │   ├── d1/         catalog, results, moderation tables
> │   ├── dayvotes/   the per-day Durable Object
> │   ├── fetcher/    guarded outside fetch (import, price, badge, claim, mentions)
> │   ├── ai/         Workers AI price reader
> │   ├── login/      Flisk Login token check
> │   ├── turnstile/  vote token check
> │   └── mail/       email service client
> ├── jobs/           cron dispatcher and each job (stars freeze, awards, price, mentions, seed, badge re-check)
> └── worker.ts       entry: fetch, scheduled, Durable Object export
> ```
>
> — `sad.md §5, Internal decomposition, verbatim` · full text: [sad.md](../sad.md)

> | Errors | Domain returns named outcomes; routes turn them into plain-language messages per `docs/design-system.md` conventions | here |
>
> — `sad.md §8, Errors, verbatim` · full text: [sad.md](../sad.md)

> | IDs | Sortable time-based ids made in the app; product identity is the normalized website host, or the app store page when there is no website | here |
>
> — `sad.md §8, IDs, verbatim` · full text: [sad.md](../sad.md)

> | Free-tier limits quoted in §2 may have changed | Medium | Re-check Cloudflare's published limits before `tasks`; adjust §7 thresholds | Tech Lead |
>
> — `sad.md §11, RISK free-tier limits, verbatim` · full text: [sad.md](../sad.md)

> **Error codes to register as named domain outcomes** (the repo has no registry yet, so these 28 codes are the contract's proposal):
>
> `account.banned`, `auth.invalid_token`, `auth.required`, `badge.not_found`, `ban.appeal_open`, `ban.evidence_required`, `ban.not_found`, `case.already_decided`, `claim.proof_missing`, `day.final`, `day.sealed`, `import.unreadable`, `launch.day_move_closed`, `launch.invalid_state`, `launch.not_live`, `launch.not_owner`, `listing.already_claimed`, `listing.locked`, `listing.not_owner`, `listing.unclaimed`, `mod.forbidden`, `product.already_launched`, `resource.not_found`, `validation.failed`, `vote.already_voted`, `vote.detail_expired`, `vote.locked`, `vote.not_found`.
>
> — `contracts/api-sync-report.md §B, drift finding 2, error codes, verbatim` · full text: [api-sync-report.md](../contracts/api-sync-report.md)

> **Theme:** theme-voto is a thin override of `@astryxdesign/theme-neutral` — neutral seed ink navy `#0F1B2D`; accent seed Voto orange `#C93A12`; page background tint cool grey `#EEF1F4` in light mode. A screen never declares a color, spacing or font value inline.
>
> — `docs/design-system.md §Token source, theme-voto, abridged` · full text: [design-system.md](../../../design-system.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Route table only: one stub per `operationId` in `contracts/openapi.yaml` (32 operations) plus `GET /badge/{listing_id}.svg`, each mapped to a module in `src/api/` that the owning task replaces. Stubs return `501` and carry no behaviour.

— `contracts/openapi.yaml, all operationIds, abridged` · full text: [openapi.yaml](../contracts/openapi.yaml)

## Acceptance criteria

No spec §5 acceptance criterion maps to this task; it is the foundation the others stand on. Its criteria are the non-functional rows it must not break, quoted verbatim:

> | Latency p95, board and listing page load | ≤ 400 ms at the edge | real-user timing, weekly |
> | Availability, board and voting | 99.9% per month while under the hosting plan's daily request limit | uptime check every minute |
>
> — `spec.md §6, NFR Latency p95, board and listing page load, Availability, board and voting, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] Init the Bun project: `package.json` scripts `dev`, `test` (`bun test`), `typecheck`, `lint`, `spectral`; dependencies React 19, React Router 7 (framework mode), `@astryxdesign/core`, a local `theme-voto` package built with `defineTheme` from the three seeds above — `package.json`, `tsconfig.json`, `theme/`
- [x] Write `wrangler.toml` for one Worker `voto` on `voto.flisk.si`: D1 binding, Durable Object binding with a SQLite-backed class `DayVotes`, Static Assets binding, Workers AI binding, one cron trigger `*/5 * * * *`; list secret names in comments (trust rules, email service key, Turnstile secret, session secret), never values — `wrangler.toml`
- [x] Create the `src/` tree exactly as inlined; `worker.ts` exports `fetch`, `scheduled` and the `DayVotes` class (empty) — `src/worker.ts`
- [x] Build the route table: for each `operationId` import a handler from its group module (`src/api/session.ts`, `votes.ts`, `listings.ts`, `listings-read.ts`, `imports.ts`, `results.ts`, `badge.ts`, `claims.ts`, `reports.ts`, `moderation.ts`), each handler a `501` stub; add one React Router route module per SCR-NN page (`src/app/routes/`) rendering an empty AppShell — `src/api/`, `src/app/`
- [x] Create job modules as no-op stubs registered in a job registry: `day-start`, `reveal-handoff`, `awards`, `seed`, `price-check`, `mentions`, `badge-recheck`, `seal-probe` — `src/jobs/`
- [x] Register the 28 error codes as a typed union with plain-language messages from `contracts/openapi.yaml` examples — `src/domain/errors.ts`
- [x] Add CI: the GEL guards workflow as in Flisk Ranker, `bun test`, `typecheck`, and `spectral lint docs/features/voto/contracts/openapi.yaml` — `.github/workflows/`, `.spectral.yaml`
- [x] Re-check Cloudflare's published free-plan limits quoted in `sad.md` §2 and §7 (requests per day, CPU per request, outside calls per request, cron triggers, D1 rows, Durable Object limits). If a number moved, edit those two sections and note it in the commit message — `docs/features/voto/sad.md`

## Edge cases

| Case | Behaviour |
|---|---|
| A stub route is called before its owner task lands | returns `501`; no partial behaviour, no data written |
| `openapi.yaml` gains or loses an operation | the route-table contract test fails until the table matches |
| A published free-tier limit differs from `sad.md` §2 | sad.md §2 and §7 thresholds are edited in this task; the alert thresholds in later tasks read from those sections |
| Secret missing in local dev | `bun run dev` starts with documented dev values from `.dev.vars.example`; production deploy refuses to start without the secrets |

## Definition of Done

- [x] `bun test` passes, including a contract test that every `operationId` in `contracts/openapi.yaml` has a route-table entry and a handler module
- [x] `bun run typecheck` and `spectral lint docs/features/voto/contracts/openapi.yaml` report 0 errors
- [x] `wrangler dev` serves `200` on `/` with the empty AppShell in theme-voto
- [x] every Hard Rule inlined above still holds (no paid binding in `wrangler.toml`)
- [x] lint + typecheck clean
