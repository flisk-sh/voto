---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0004 — Serve one cached board page and shuffle it in the browser

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Each person must see their own stable order all day, so no slot is worth buying. Rendering per person on the server would defeat caching and burn the free CPU and request budget.

## Decision drivers

- Fits the free tier (quality goal 3)
- Shuffle stays the same for one person all launch day (CONTEXT Shuffle)
- Seal: nothing per person or per count rendered on the server

## Considered options

1. **One cached page, shuffled in the browser** with a seed from the person (or browser) and the day.
2. **Shuffle on the server** per request.

## Decision outcome

**Chosen:** One cached page shuffled in the browser. Every person gets the same bytes from cache; the order is computed locally from a seed.

## Consequences

**Positive**
- Board page served from cache, near-zero CPU
- Paging and reload stay consistent because the seed is stable

**Negative**
- Without scripts the board shows a fixed daily order, the same for everyone; acceptable fallback
- A technical person can compute others' orders, which reveals nothing about votes
- The board is a "light page": the server renders the heading and a plain `<noscript>` list, the launch list travels as data, and the browser draws the rows after it loads. A first visit shows three skeleton rows until the browser bundle has run. The bundle is 1.59 MB (521 KB gzipped) as built on 2026-11-29; that is the price of the light page and is recorded in screens.md SCR-01 (state `light`)

**Neutral**
- The seed function is shared with tests so order is reproducible

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: ADR-0002, ADR-0008
