---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0013 — Seed Voto from Ranker's website-only products and make Ranker repo-only

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Voto needs content at launch, and the owner decided Ranker keeps only GitHub repos. Ranker already lists website-only products (Ranker #68).

## Decision drivers

- Seeded unclaimed listings (spec US-11, AC-30)
- Ranker sends repo-less products to Voto (spec AC-31)
- Avoid other boards' terms-of-use risk (owner decision)

## Considered options

1. **Import Ranker's website-only products as unclaimed listings, then make Ranker repo-only.**
2. **Also pull public listings from other launch boards.**

## Decision outcome

**Chosen:** Seed from Ranker only. Order: Voto live, seed imported and checked, then Ranker drops website-only products and links each to its Voto listing.

## Consequences

**Positive**
- Content on day one with no terms-of-use risk
- Clean split: Ranker for stars, Voto for launches

**Negative**
- Two repos change in a set order
- Seeded listings start without price facts until claimed or checked

**Neutral**
- Ranker keeps a redirect from old website-only pages to Voto listings

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: ADR-0001
