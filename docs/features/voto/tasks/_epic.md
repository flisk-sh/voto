# Epic — voto

> **Spec:** [spec.md](../spec.md) · **Design:** [sad.md](../sad.md) · **Data model:** [data-model.md](../data-model.md) · **API:** [openapi.yaml](../contracts/openapi.yaml) · **Screens:** [screens.md](../screens.md) · **ADRs:** [adr/](../adr/)

## Goal

Ship Voto, a daily launch board for any product at voto.flisk.si where every launch day is sealed until its reveal, every vote counts by the trust of the account that cast it, and Makers privately see how many votes did not count by broad reason (spec §2 Goals). The whole product runs as one Cloudflare Worker on the free plan.

## Scope

- **In:** one Worker with server-rendered pages (React 19, React Router 7, Astryx), the API, the Day votes Durable Object, the D1 catalog, the cron dispatcher and its jobs, the launch badge image, and the docs that hand Ranker its part (AC-31).
- **Out:** paid placement and sponsored slots; live counts or ranks for anyone; publishing the anti-cheat rules; ranking open source repos by stars (stays in Flisk Ranker); comments and Q&A threads (spec §3). The Ranker-side code change and the Google sign-in change in login.flisk.si are other repos; T24 only documents them.

## Task map

```mermaid
flowchart LR
    T1["T1 wiring"]
    T2["T2 migration"]
    T3["T3 domain"]
    T4["T4 domain"]
    T5["T5 domain"]
    T6["T6 infra"]
    T7["T7 infra"]
    T8["T8 infra"]
    T9["T9 app"]
    T10["T10 ports"]
    T11["T11 ports"]
    T12["T12 ports"]
    T13["T13 ports"]
    T14["T14 ports"]
    T15["T15 app"]
    T16["T16 app"]
    T17["T17 ui"]
    T18["T18 ui"]
    T19["T19 ui"]
    T20["T20 ui"]
    T21["T21 ui"]
    T22["T22 ui"]
    T23["T23 tests"]
    T24["T24 docs"]
    T1 --> T2
    T1 --> T3
    T1 --> T4
    T3 --> T5
    T2 --> T6
    T3 --> T6
    T5 --> T7
    T1 --> T8
    T4 --> T9
    T6 --> T9
    T7 --> T9
    T6 --> T10
    T7 --> T10
    T8 --> T10
    T3 --> T11
    T6 --> T11
    T3 --> T12
    T6 --> T12
    T8 --> T12
    T5 --> T13
    T6 --> T13
    T7 --> T13
    T8 --> T13
    T9 --> T13
    T3 --> T14
    T6 --> T14
    T6 --> T15
    T8 --> T15
    T9 --> T15
    T3 --> T16
    T8 --> T16
    T15 --> T16
    T10 --> T17
    T14 --> T17
    T10 --> T18
    T11 --> T18
    T13 --> T18
    T14 --> T18
    T11 --> T19
    T12 --> T19
    T10 --> T20
    T11 --> T20
    T13 --> T20
    T14 --> T20
    T12 --> T21
    T14 --> T21
    T13 --> T22
    T16 --> T23
    T17 --> T23
    T18 --> T23
    T19 --> T23
    T20 --> T23
    T21 --> T23
    T22 --> T23
    T23 --> T24
```

Waves: wave 1 = T1, wave 2 = T2, T3, T4, T8, wave 3 = T5, T6, wave 4 = T7, T11, T12, T14, wave 5 = T9, T10, T19, T21, wave 6 = T13, T15, T17, wave 7 = T16, T18, T20, T22, wave 8 = T23, wave 9 = T24.

## Tasks

See [tracker.md](./tracker.md) for status. Machine contract: [tasks.json](../tasks.json).

| # | Task | Layer | Blocked by | DoD (short) |
|---|---|---|---|---|
| T1 | Scaffold the Voto Worker, tooling, route table and error outcomes | wiring | — | `bun test` passes, including a contract test that every `operationId` in `contracts/openapi.yaml` has a route-table entry and a handler module |
| T2 | Promote the 14 staged catalog migrations to the live D1 tree | migration | T1 | every staged pair is present in `migrations/` byte for byte and applies to an empty D1 with `wrangler d1 migrations apply --local` |
| T3 | Build the launch calendar, launch rules and listing rules in the domain | domain | T1 | unit tests pass for calendar (including both DST changes), launch-day range, move rule, lock, product key, validation (one test per field limit) and offer expiry |
| T4 | Build trust scoring, not-counted grouping and ranking in the domain | domain | T1 | unit and property tests pass using only the sample rules file |
| T5 | Build the vote rules and the moderation rules in the domain | domain | T3 | unit tests cover every decision above and every branch in the inlined flows |
| T6 | Build the D1 repositories, snapshot cache and test fixtures | infra | T2, T3 | repository tests pass on the promoted migrations |
| T7 | Build the Day votes Durable Object: cast, take back, lock, seal | infra | T5 | the interface test proves no pre-close operation can return a tally (QG-1) |
| T8 | Build the guarded fetcher, login, Turnstile, mail and price-reader adapters | infra | T1 | tests with fakes pass for every adapter, including the private-address and redirect cases |
| T9 | Build the reveal alarm: score the day, write results, correct a day | app | T4, T6, T7 | a test reveals a day with established, new and automated voters and asserts the scores and the Maker totals by group (AC-13, AC-14, AC-15) |
| T10 | Build the session, notice and vote endpoints | ports | T6, T7, T8 | contract tests pass for every status of the eight operations |
| T11 | Build the submit, edit, move-day, review and relaunch endpoints | ports | T3, T6 | contract tests pass for all six operations and every status in the table above |
| T12 | Build the one-link import, the badge image, badge verification and claim endpoints | ports | T3, T6, T8 | contract tests pass for all five operations |
| T13 | Build the report, appeal, case, vote-detail, ban and correction endpoints | ports | T5, T6, T7, T8, T9 | contract tests pass for all eight operations |
| T14 | Build the board, day results, launch results, listing and mentions read endpoints | ports | T3, T6 | contract tests pass for all five operations |
| T15 | Build the cron dispatcher, day start, reveal hand-off, awards and seeding jobs | app | T6, T8, T9 | tests with a fake clock and fakes pass for each job, including reruns |
| T16 | Build the price check, mentions and badge re-check jobs | app | T3, T8, T15 | tests for AC-19 (price change detected and Maker asked), AC-27 (badge re-check keeps or clears verification) and AC-29 (mentions saved, no effect on score or rank) pass |
| T17 | Build the board, day results and sign-in screens (SCR-01, SCR-02, SCR-04) | ui | T10, T14 | component tests pass for every state in the three tables above |
| T18 | Build the listing page and the report dialog (SCR-03, SCR-11) | ui | T10, T11, T13, T14 | component tests pass for every state of SCR-03 and SCR-11 |
| T19 | Build the paste-link and listing form screens (SCR-05, SCR-06) | ui | T11, T12 | component tests pass for every state in SCR-05 and SCR-06 |
| T20 | Build My launches, My launch results and the account notice (SCR-07, SCR-08, SCR-14) | ui | T10, T11, T13, T14 | component tests pass for every state of SCR-07, SCR-08 and SCR-14 |
| T21 | Build the launch badge and claim screens (SCR-09, SCR-10) | ui | T12, T14 | component tests pass for every state of SCR-09 and SCR-10 |
| T22 | Build the Moderator queue and case screens (SCR-12, SCR-13) | ui | T13 | component tests pass for every state of SCR-12 and SCR-13 |
| T23 | Verify the seal end to end, the daily seal probe, and the load and CPU budget | tests | T16, T17, T18, T19, T20, T21, T22 | the end-to-end suite passes, including the seal phase over every surface |
| T24 | Document the Ranker hand-over, the rollout order and the operator runbook | docs | T23 | both documents exist and name the order Voto live, seed checked, then Ranker change |

## Risks / Hard rules

- **Seal:** no code path, page, API response, job, badge or export may expose a count or rank of a sealed day, Moderators included (spec §6 NFR, sad §8). T7 has no tally operation; T14, T17 and T23 test it.
- **Free plan only:** no paid service anywhere (sad §2). Re-check the quoted free-tier limits in T1 before building on them.
- **Trust rules secret:** thresholds never enter the repo, a response or a log (ADR-0011, T4, T9).
- **One guarded fetcher:** every outside page goes through T8's fetcher (ADR-0014).
- **Open question OQ-API-1** in `contracts/api-sync-report.md` is open. Tasks that depend on its missing flows say so: T5, T10, T11, T12, T13, T15, T9, T22. They build from `openapi.yaml` and the ACs; the flows are not drawn here.
- **Other open items carried, not decided here:** spec §8 tie rank (T4 uses the stated default), a flagged launch approved after 00:01 PT (T3), relaunch minimum time (T11, T22), a response code for the 3-submissions-per-day limit that `openapi.yaml` does not define (T11), automatic spam-check rules that no document specifies (T11), and no `seal_probe` value in `job_run.job` (T23).
