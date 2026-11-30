---
status: Accepted
owner: "odykyi"
reviewers: ["Tech Lead", "Security Lead"]
updated_at: "2026-11-29"
feature_size: "L"
ticket: "voto"
---

# 0002 — Render pages on the server with React 19, React Router 7 and Astryx

- **Status:** Accepted
- **Date:** 2026-11-29
- **Deciders:** odykyi, with Claude during the design walk

## Context

Astryx, the chosen design system, needs React 19. Launch links are shared on social apps, so previews and a fast first view matter, and listings should be findable by search engines.

## Decision drivers

- Latency p95, board and listing page load ≤ 400 ms at the edge (spec §6)
- Astryx needs React 19 (docs/design-system.md)
- Responsive, phone and desktop equally (ux-flows.md)

## Considered options

1. **Server-rendered React with hydration** using React Router 7 framework mode on Workers.
2. **Browser-only React app** loading data from the API.

## Decision outcome

**Chosen:** Server-rendered React with React Router 7. It gives fast first views and real link previews while using Astryx as designed.

## Consequences

**Positive**
- Shareable links preview well; search engines see listings
- One React codebase for server and browser

**Negative**
- Server rendering costs CPU against the 10 ms limit, so renders must be cached (ADR-0008)
- Larger script bundle than Ranker's plain pages

**Neutral**
- React Router could later move to static pre-rendering for the board if CPU stays tight

## Links

- Spec: [[../spec.md]]
- SAD: [[../sad.md]] §4
- Related ADR: ADR-0004, ADR-0008
