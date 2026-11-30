---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0001 — Run Voto as one Cloudflare Worker on the free plan

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Voto needs pages, an API and timed jobs. The owner requires zero hosting spend. Flisk Ranker already runs as one Cloudflare Worker with D1 and hit free-tier limits, which taught us where the limits bite.

## Decision drivers

- Free plan only (owner decision 2026-11-29; SAD §2)
- Quality goal 3: fits the free tier
- Same house style as Ranker (SAD §2 Conventions)

## Considered options

1. **One Worker for pages, API and jobs** on the free plan.
2. **Front and API split**: a Pages site plus a separate Worker for API and jobs, also free.

## Decision outcome

**Chosen:** One Worker on the free plan. One deploy and one domain; a split adds a second deploy without lifting any free limit.

## Consequences

**Positive**
- One deploy, one set of secrets, one domain
- Matches Ranker, so tooling and lessons carry over

**Negative**
- Every request, page or API, counts against one 100,000-a-day limit
- 10 ms CPU per request shapes rendering (ADR-0002, ADR-0008)
- No queues: timed work must batch (ADR-0009)

**Neutral**
- Splitting the front out later is possible without changing the domain modules

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: ADR-0008, ADR-0009
