## Summary

Voto, a sealed daily launch board for any product: no counts or ranks during the day, a fresh shuffle for each viewer, trust-weighted votes, and a private "votes that did not count" total for Makers after the reveal. It is one Cloudflare Worker on the free plan (D1 plus a Durable Object per launch day). See [spec](docs/features/voto/spec.md) and the [changelog](docs/features/voto/changelog.md). Review verdict: APPROVED at `98e9c8d` after three fix laps.

## Acceptance criteria

AC-01 to AC-30 (with AC-03b and AC-11b) each have a named test; `test/e2e/ac-coverage.test.ts` checks that. Observed in a real run of the app's HTTP surface (see Verification):

- AC-01 the sealed board returns every launch and no vote or rank field
- AC-03 a signed-in vote returns a sealed receipt that opens at the day end
- AC-04 a repeat vote returns 409 `vote.already_voted` and one row stays
- AC-05 after 22:00 PT a vote returns 409 `vote.locked` with the lock message
- AC-06 a visitor vote returns 401 `auth.required`; sign-in is GitHub only until login.flisk.si supports Google (accepted gap)
- AC-31 is not in this PR: it moved to `docs/ranker-handoff.md` as a hand-over item (owner decision)

## Design

- Spec: `docs/features/voto/spec.md`
- Architecture: `docs/features/voto/sad.md`
- Decisions: `docs/features/voto/adr/` (ADR-0001 to ADR-0014)
- Data model + migrations: `docs/features/voto/data-model.md` (migrations 01 to 17 in `migrations/`)
- API: `docs/features/voto/contracts/openapi.yaml`
- Review record: `docs/features/voto/_review/review-2026-11-29.md`

## Tasks (SDD-Task trailers)

24 commits carry an `SDD-Task` trailer: `git log --grep SDD-Task`. Review fix laps follow them (`fix(...)`, `perf(...)`, `test(...)` commits up to `f881e7b`); review records are `370d9bb`, `cbb934b`, `2426a78`, `98e9c8d`.

## Verification

Gate re-run for this ship, on `98e9c8d`:

- `bun test`: 818 pass, 0 fail, 8 snapshots, 51 files
- `bunx tsc --noEmit`: clean
- `bunx biome check .`: clean (183 files)
- `bunx spectral lint docs/features/voto/contracts/openapi.yaml`: no results with severity error
- Ran the feature: the Worker's HTTP surface was driven in Bun over the in-memory D1 and Durable Object fakes from `test/support/world.ts` (AC-01, 03, 04, 05, 06 above). **Not run on Workers:** Cloudflare Workers CPU, real D1 and real Durable Objects were not exercised. The 10 ms CPU assertions are Bun main-thread numbers, not Workers numbers.

## Open items (honest list)

- **ASK 3 (open):** the login.flisk.si token contract and Ranker's stars and seed endpoint shapes are assumed, not confirmed.
- **ASK 7 (open):** Ranker has no listing-lookup endpoint; not built, noted in `docs/ranker-handoff.md`.
- **User-delegated decisions:** ASK 13 (claim proven by meta tag or `/.well-known/voto.txt` only, AC-30 reworded), ASK 14 (happy-dom allowed as a dev dependency), ASK 15 (daily usage-query-failed alert, 40 imports a day per person).
- **Minors still open:** N8, N9, N17, N19. N10 (an empty-named seed item failing the whole batch) was fixed after the review, in fff2726.
- **Workers CPU unmeasured;** measure after the first deploy.
- **`src/adapters/meter.ts` header overstates the Durable Object and batch limits;** the runbook says to re-check them.
- **Placeholders in `wrangler.toml`:** the D1 `database_id` and `TURNSTILE_SITE_KEY` (plus `OWNER_EMAIL` and `MODERATORS`) must be filled in before deploy.
- **`[ai]` binding kept** because `src` reads `env.AI`.

## Operational notes

- Migrations 01 to 17 (each has a `down`) plus the Durable Object day-vote schema. Apply before the first deploy; roll back with the `down` files in reverse order and the previous Worker version.
- Secrets (names only): `TRUST_RULES`, `SESSION_SECRET`, `LOGIN_VERIFY_KEY`, `TURNSTILE_SECRET`, `EMAIL_SERVICE_KEY`, optional `CF_ANALYTICS_TOKEN` (usage alerts are off without it).
- **The deploy is the owner's to run,** following `docs/runbook.md`. This PR does not deploy anything.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
