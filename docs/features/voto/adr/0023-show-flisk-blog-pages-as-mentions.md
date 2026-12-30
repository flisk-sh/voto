# ADR-0023: Show Flisk blog pages as mentions

- Status: Accepted (2026-12-31)

## Context

[Flisk Press](https://github.com/flisk-sh/flisk.si/blob/main/docs/adr/0013-flisk-press-publishes-stories-by-itself.md) reads VOTO's launches, and the owner asked for the way back: what Press writes should show on VOTO.

## Decision

The `mentions` job reads `https://flisk.si/blog/stories.json` once a tick, when a due listing has a source repo. A page that lists that repo is saved as a mention with source `flisk`, the newest three at most. A mention changes no score and no rank.

## Consequences

- No secret and no write API: VOTO reads a public file.
- One more outside call a tick, inside the same budget.
- Only listings with a source repo can match, so most products show nothing.
- The blog is ours, and the mention says "on the Flisk blog", so nobody takes it for an outside voice.
