---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0008 — Keep the catalog in D1 and serve reads from cached snapshots

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Listings, launches, results, accounts and moderation need a relational store. Ranker burned its free D1 read budget by scanning the catalog on page views until it cached snapshots.

## Decision drivers

- D1 free: 5 million rows read per day (SAD §2)
- 10 ms CPU per request (SAD §2)
- Board and listing p95 ≤ 400 ms (spec §6)

## Considered options

1. **D1 plus Cache API snapshots** of rendered pages and badges, keyed by day and state.
2. **D1 read on every request**.
3. **Workers KV for the catalog** (free tier allows only 1,000 writes a day).

## Decision outcome

**Chosen:** D1 with cached snapshots. Pages and badges are rendered once per day and state and served from cache; D1 is read when a snapshot is missing or dropped.

## Consequences

**Positive**
- Most requests cost no D1 reads and little CPU
- Uses Ranker's proven fix from the start

**Negative**
- Snapshot dropping must be correct on reveal, correction and edit, or stale pages show
- Cache is per data center, so first views in a new region render once

**Neutral**
- Snapshot keys include the day and seal state so a sealed render can never be served after reveal by accident

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §5
- Related ADR: ADR-0001, ADR-0002, ADR-0004
