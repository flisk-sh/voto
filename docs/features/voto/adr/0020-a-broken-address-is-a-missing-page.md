---
status: Accepted
owner: "odykyi"
updated_at: "2026-12-27"
ticket: "voto"
---

# 0020 — A broken address is a missing page, not a crash

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** odykyi (asked that these errors do not come back), with Claude for the details

## Context

An address can hold a broken %-sequence, such as `/listings/%E0%A4%A`. Scanners send them all day. `decodeURIComponent` throws on them
("URI malformed"). Nothing caught that, so the Worker crashed, on pages and on `/api`. It was repaired in pull request 41 without a written rule.

## Decision

- What a visitor types is decoded in one place for all routes, `matchRoute` in `src/api/routes.ts`. If it cannot be decoded, no route matches and the
  answer is 404.
- Any other code that decodes text from outside catches the failure where it decodes, as `safeNext` in `src/app/routes/signIn.tsx` does.

## How it is checked

- `test/route-table.test.ts` tries a broken address on every route that has a parameter, so a new route is covered by itself.
- `test/dom/dogfood-2026-12-27.test.tsx` opens a page with one.
