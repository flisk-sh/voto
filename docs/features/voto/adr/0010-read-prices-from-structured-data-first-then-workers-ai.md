---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0010 — Read prices from structured data first, then Workers AI

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Import and weekly price checks must read a price from a pricing page. Many pages carry machine-readable price markup or app store data; many do not.

## Decision drivers

- Import fills the form within 5 s p95 (spec §6)
- Price check every 7 days per plan and currency (spec §6)
- Free plan only (SAD §2)

## Considered options

1. **Structured data first, then a short Workers AI read**, always marked imported.
2. **Structured data only**, the Maker types the rest.

## Decision outcome

**Chosen:** Structured data first, then Workers AI within its free daily allowance. The Maker always confirms, so a misread never becomes a fact on its own.

## Consequences

**Positive**
- More listings arrive with a price filled in
- Free

**Negative**
- AI reads can be wrong and use the daily allowance; checks queue to the next day when it runs out

**Neutral**
- The reader is one adapter; a different model can replace it

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §5
- Related ADR: ADR-0014
