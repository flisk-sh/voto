---
id: T8
title: "Build the guarded fetcher, login, Turnstile, mail and price-reader adapters"
layer: "infra"
deps: ["T1"]
blocks: ["T10", "T12", "T13", "T15", "T16"]
acs: ["AC-06", "AC-14"]
files_hint: ["src/adapters/fetcher/", "src/adapters/ai/", "src/adapters/login/", "src/adapters/turnstile/", "src/adapters/mail/", "test/adapters/"]
owner: "odykyi"
estimate: "8h"
context_budget: "M"
status: "done"
step: "COMMIT"
---

# T8 — Build the guarded fetcher, login, Turnstile, mail and price-reader adapters

**To the executing agent:** work from what is inlined here. If a slice is insufficient, ambiguous, or contradicts the code in front of you, open the named file for the full text and follow that. Do not invent the missing part.

## Place in the sequence

- **Blocked by:** T1 — Scaffold the Voto Worker, tooling, route table and error outcomes · **Blocks:** T10 — Build the session, notice and vote endpoints, T12 — Build the one-link import, the badge image, badge verification and claim endpoints, T13 — Build the report, appeal, case, vote-detail, ban and correction endpoints, T15 — Build the cron dispatcher, day start, reveal hand-off, awards and seeding jobs, T16 — Build the price check, mentions and badge re-check jobs · **Wave:** 2 (earliest wave this task can start in).
- **Lane:** own lane (five adapter folders, none shared).

## Why (user story)

> **As a** Voter
> **I want** to vote for any of today's launches and take a vote back until the vote lock
> **So that** I can support products I like and change my mind
>
> — `spec.md §4, US-02, verbatim` · full text: [spec.md](../spec.md)

> **As a** Maker
> **I want** to paste one link (my website, an app store page, a package page, a source repo or a Product Hunt page) and get a filled-in listing
> **So that** launching takes minutes and the listing facts start from what my product already publishes
>
> — `spec.md §4, US-08, verbatim` · full text: [spec.md](../spec.md)

Every call that leaves the Worker or checks a token goes through these five adapters, so the safety rules live in one place each.

## Inlined context

> **Chosen:** One guarded fetcher for every outside page.
>
> — `adr/0014-fetch-every-outside-page-through-one-guarded-fetcher.md §Decision outcome, ADR-0014, verbatim` · full text: [0014-fetch-every-outside-page-through-one-guarded-fetcher.md](../adr/0014-fetch-every-outside-page-through-one-guarded-fetcher.md)

> **Chosen:** Invisible Turnstile on each vote. It is free, runs in the background, and its failure is a strong automation signal at reveal.
>
> — `adr/0006-check-every-vote-with-an-invisible-turnstile-challenge.md §Decision outcome, ADR-0006, verbatim` · full text: [0006-check-every-vote-with-an-invisible-turnstile-challenge.md](../adr/0006-check-every-vote-with-an-invisible-turnstile-challenge.md)

> **Chosen:** Add Google to login.flisk.si. One shared, already reviewed login; Voto only checks the signed token and keeps a session cookie.
>
> — `adr/0007-sign-in-through-login-flisk-si-with-google-added.md §Decision outcome, ADR-0007, verbatim` · full text: [0007-sign-in-through-login-flisk-si-with-google-added.md](../adr/0007-sign-in-through-login-flisk-si-with-google-added.md)

> **Chosen:** Structured data first, then Workers AI within its free daily allowance. The Maker always confirms, so a misread never becomes a fact on its own.
>
> — `adr/0010-read-prices-from-structured-data-first-then-workers-ai.md §Decision outcome, ADR-0010, verbatim` · full text: [0010-read-prices-from-structured-data-first-then-workers-ai.md](../adr/0010-read-prices-from-structured-data-first-then-workers-ai.md)

> **Chosen:** A free email tier for the few messages that matter, with in-app notices always shown too.
>
> — `adr/0012-send-the-few-important-notices-through-a-free-email-service-tier.md §Decision outcome, ADR-0012, verbatim` · full text: [0012-send-the-few-important-notices-through-a-free-email-service-tier.md](../adr/0012-send-the-few-important-notices-through-a-free-email-service-tier.md)

> | Outside fetching | One guarded fetcher: public addresses only, size and time limits, no cookies, identifies as Voto | ADR-0014 |
>
> — `sad.md §8, Outside fetching, verbatim` · full text: [sad.md](../sad.md)

> - Import used to fetch internal or private addresses: only public web pages are fetched.
>
> — `spec.md §6.1, abuse case, import, verbatim` · full text: [spec.md](../spec.md)

> | Authentication | Flisk Login token checked once, then a signed session cookie; GitHub and Google | ADR-0007 |
>
> — `sad.md §8, Authentication, verbatim` · full text: [sad.md](../sad.md)

> | Notifications | In-app notice always; email to Makers only for ban, rejection, price change, appeal outcome; email to the owner for operational alerts | ADR-0012 |
>
> — `sad.md §8, Notifications, verbatim` · full text: [sad.md](../sad.md)

> | Flisk Login (login.flisk.si) | System (internal, other repo) | GitHub and Google sign-in; returns a short-lived signed token that must include the provider account's creation date (needed for vote trust) |
>
> — `sad.md §3, Flisk Login row, verbatim` · full text: [sad.md](../sad.md)

> | Login token must carry provider account age, a change in the login repo | Medium | Ship together with the Google change; until then trust uses Voto activity only | odykyi |
>
> — `sad.md §11, RISK login token, verbatim` · full text: [sad.md](../sad.md)

> - Deviation from spec AC-06, accepted by owner: Voto may launch with GitHub sign-in only until Google lands in login.flisk.si.
>
> — `sad.md §11, accepted debt, AC-06, verbatim` · full text: [sad.md](../sad.md)

> ```text
> # Web=Web frontend, API=Backend service, TS=Turnstile, Day=Day votes
>     API->>TS: verify token
>     TS-->>API: passed or failed, recorded as a signal
> ```
>
> — `sad.md §6, «Critical flow 1, Turnstile steps», abridged` · full text: [sad.md](../sad.md)

> - Cloudflare Workers, **free plan only** (owner decision 2026-11-29). Limits to design for, to be re-checked against Cloudflare's current published limits before `tasks`: 100,000 Worker requests per day, 10 ms CPU per request, 50 outside calls per request, a small number of cron triggers per account (shared with Ranker and other Flisk Workers).
>
> — `sad.md §2, 50 outside calls per request, verbatim` · full text: [sad.md](../sad.md)

**Fallback:** insufficient or contradicted by the code → read the named file in full ([spec.md](../spec.md) · [sad.md](../sad.md) · [data-model.md](../data-model.md) · [openapi.yaml](../contracts/openapi.yaml) · [adr/](../adr/)) and follow it. Do not guess.

## Data delta

No DB changes.

## API contract

Internal — no API surface.

## Acceptance criteria

### AC-06 — authorization

> **Given** a Visitor is not signed in
> **When** the Visitor tries to vote
> **Then** the system does not record a vote and asks the Visitor to sign in with a GitHub or Google account first
>
> — `spec.md §5, AC-06, verbatim` · full text: [spec.md](../spec.md)

### AC-14 — domain invariant

> **Given** a launch received votes from proven automation
> **When** the day is revealed
> **Then** those votes add nothing to the score, and the launch's score is never lowered below what its other votes earn
>
> — `spec.md §5, AC-14, verbatim` · full text: [spec.md](../spec.md)

## Checklist

- [x] Guarded fetcher `fetchPublic(url, opts)`: public web addresses only (reject IP literals in private, loopback and link-local ranges, `localhost`, single-label and internal hostnames), size and time limits, no cookies, `User-Agent` names Voto, redirects re-checked at every hop; counts each outside call against a per-run budget of 40 — `src/adapters/fetcher/guarded-fetch.ts`. Size and time limits are not set by any document: start with 1 MB and 4 s as named constants
- [x] Price reader on the Workers AI binding: input page text, output `{plans}` or nothing, output validated against a schema; no throw on a bad model answer — `src/adapters/ai/price-reader.ts`
- [x] Login adapter: verify the Flisk Login signed token once (provider, provider user id, display name, avatar, email if given, provider account creation date) and issue/verify the signed session cookie `voto_session`; a token without the creation date is accepted and trust then uses Voto activity only — `src/adapters/login/`
- [x] Turnstile adapter: verify a token server side; a failed or unreachable check returns `{ok: false}` as a signal and never an error to the Voter — `src/adapters/turnstile/verify.ts`
- [x] Mail adapter: `send(to, kind, body)` to the email service; failure leaves the in-app notice intact and `emailed_at` empty — `src/adapters/mail/send.ts`
- [x] Each adapter has a fake with the same interface for `bun test` — `test/adapters/`

## Edge cases

| Case | Behaviour |
|---|---|
| URL resolves to `http://169.254.169.254/` or `http://localhost:8080/` | refused before any request; reported as unreadable (AC-26 path) |
| Redirect from a public host to a private address | refused at that hop |
| Response larger than the size limit, or slower than the time limit | aborted; treated as unreadable |
| Outside-call budget for the run is used up | the fetcher refuses further calls; the caller defers to a later tick |
| Turnstile unreachable | vote proceeds with `turnstile_ok = 0` as a signal |
| Login token expired or badly signed | `auth.invalid_token`; no session set |
| Email service down | notice stays in-app; the send is retried by the job that created it |

## Definition of Done

- [x] tests with fakes pass for every adapter, including the private-address and redirect cases
- [x] a test shows the fetcher never sends cookies and always identifies as Voto
- [x] a failed Turnstile check never produces an error response (AC-14 signal)
- [x] a request without a valid session reaches no write path (AC-06, checked again in T10)
- [x] every Hard Rule inlined above still holds
- [x] lint + typecheck clean
