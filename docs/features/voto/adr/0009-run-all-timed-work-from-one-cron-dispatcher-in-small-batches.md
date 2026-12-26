---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0009 — Run all timed work from one cron dispatcher in small batches

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Voto needs weekly price checks, a Ranker stars freeze, award issuing, hourly mentions, seeding, badge and claim checks and email. The free plan allows few cron triggers per account, shared with other Flisk Workers, and 50 outside calls per run.

## Decision drivers

- Free plan only, no queues (SAD §2)
- Reveal ≤ 15 min after 24:00 PT (spec §6)
- Mentions within 1 hour (spec §6)

## Considered options

1. **One trigger every 5 minutes** running a dispatcher that picks due jobs by Pacific Time and caps each run at 40 outside calls.
2. **One cron trigger per job**.

## Decision outcome

**Chosen:** One dispatcher every 5 minutes. It fits the account's trigger budget and keeps every run under the outside-call limit. The reveal itself runs in each day's Durable Object alarm (ADR-0003); the dispatcher only checks it finished and drops sealed snapshots.

## Consequences

**Positive**
- One trigger for Voto
- Back-pressure is natural: work left over runs next tick

**Negative**
- Jobs must be resumable and idempotent
- A 5-minute tick bounds how fast a job can start

**Neutral**
- Job state kept in D1 job rows, which also serve as the log

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §7
- Related ADR: ADR-0001, ADR-0005

## Amendment 2026-11-29 (the cron slot)

The free plan allows 5 cron triggers per account and the account has used them all (Cloudflare error 10072 at the first deploy). The dispatcher is unchanged; what starts it changed. `POST /internal/tick`, guarded by the `TICK_TOKEN` bearer secret and called every 5 minutes by a scheduled GitHub Actions workflow, runs the same function as `scheduled`. The cron trigger comes back whenever a slot is free. Late or skipped GitHub runs only delay jobs, because the tick resumes across runs. See docs/runbook.md, "The tick".

## Amendment 2026-12-26 (the clock)

GitHub skipped most scheduled runs, so the tick now runs from a Durable Object alarm, and the workflow only starts it. See ADR-0017.
