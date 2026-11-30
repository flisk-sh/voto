# Tracker — voto

> Status of every task in the epic. `implement` updates **Status** and **Step** after every
> subagent it runs (and commits them with the task), so this table shows where the run is right now.
> Status: `todo` · `in_progress` · `blocked` · `review` · `done`.
> Step: `SELECT` · `RED` · `GREEN` · `REFACTOR` · `GATE` · `REVIEW` · `COMMIT` (`—` before the task starts).
> A `blocked` row carries its reason in Step, e.g. `GATE — lint red after 3 retries`.

| # | Task | Layer | Owner | Estimate | Blocked by | Status | Step |
|---|---|---|---|---|---|---|---|
| T1 | Scaffold the Voto Worker, tooling, route table and error outcomes | wiring | odykyi | 6h | — | done | COMMIT |
| T2 | Promote the 14 staged catalog migrations to the live D1 tree | migration | odykyi | 5h | T1 | done | COMMIT |
| T3 | Build the launch calendar, launch rules and listing rules in the domain | domain | odykyi | 7h | T1 | done | COMMIT |
| T4 | Build trust scoring, not-counted grouping and ranking in the domain | domain | odykyi | 7h | T1 | done | COMMIT |
| T5 | Build the vote rules and the moderation rules in the domain | domain | odykyi | 7h | T3 | done | COMMIT |
| T6 | Build the D1 repositories, snapshot cache and test fixtures | infra | odykyi | 8h | T2, T3 | done | COMMIT |
| T7 | Build the Day votes Durable Object: cast, take back, lock, seal | infra | odykyi | 8h | T5 | done | COMMIT |
| T8 | Build the guarded fetcher, login, Turnstile, mail and price-reader adapters | infra | odykyi | 8h | T1 | done | COMMIT |
| T9 | Build the reveal alarm: score the day, write results, correct a day | app | odykyi | 8h | T4, T6, T7 | done | COMMIT |
| T10 | Build the session, notice and vote endpoints | ports | odykyi | 7h | T6, T7, T8 | done | COMMIT |
| T11 | Build the submit, edit, move-day, review and relaunch endpoints | ports | odykyi | 8h | T3, T6 | done | COMMIT |
| T12 | Build the one-link import, the badge image, badge verification and claim endpoints | ports | odykyi | 8h | T3, T6, T8 | done | COMMIT |
| T13 | Build the report, appeal, case, vote-detail, ban and correction endpoints | ports | odykyi | 8h | T5, T6, T7, T8, T9 | done | COMMIT |
| T14 | Build the board, day results, launch results, listing and mentions read endpoints | ports | odykyi | 8h | T3, T6 | done | COMMIT |
| T15 | Build the cron dispatcher, day start, reveal hand-off, awards and seeding jobs | app | odykyi | 8h | T6, T8, T9 | done | COMMIT |
| T16 | Build the price check, mentions and badge re-check jobs | app | odykyi | 7h | T3, T8, T15 | done | COMMIT |
| T17 | Build the board, day results and sign-in screens (SCR-01, SCR-02, SCR-04) | ui | odykyi | 8h | T10, T14 | done | COMMIT |
| T18 | Build the listing page and the report dialog (SCR-03, SCR-11) | ui | odykyi | 8h | T10, T11, T13, T14 | done | COMMIT |
| T19 | Build the paste-link and listing form screens (SCR-05, SCR-06) | ui | odykyi | 8h | T11, T12 | done | COMMIT |
| T20 | Build My launches, My launch results and the account notice (SCR-07, SCR-08, SCR-14) | ui | odykyi | 8h | T10, T11, T13, T14 | done | COMMIT |
| T21 | Build the launch badge and claim screens (SCR-09, SCR-10) | ui | odykyi | 5h | T12, T14 | done | COMMIT |
| T22 | Build the Moderator queue and case screens (SCR-12, SCR-13) | ui | odykyi | 8h | T13 | done | COMMIT |
| T23 | Verify the seal end to end, the daily seal probe, and the load and CPU budget | tests | odykyi | 8h | T16, T17, T18, T19, T20, T21, T22 | done | COMMIT |
| T24 | Document the Ranker hand-over, the rollout order and the operator runbook | docs | odykyi | 3h | T23 | done | COMMIT |

**Total:** 24 tasks, ~21.8 person-days (174 hours).
