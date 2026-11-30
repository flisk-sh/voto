# Audit — data-model voto (2026-11-29)

**Migrations are staged. They are not yet in a live `migrations/` tree, and `implement` promotes them.**

## Staged files

D1 catalog, in promote order. Each one has a `.up.sql` and a `.down.sql`:

1. `docs/features/voto/migrations/01_create_account`
2. `02_create_notice`
3. `03_create_listing`
4. `04_create_listing_plan`
5. `05_create_price_check`
6. `06_create_mention`
7. `07_create_claim`
8. `08_create_launch_day`
9. `09_create_launch`
10. `10_create_launch_result`
11. `11_create_award`
12. `12_create_mod_case`
13. `13_create_ban`
14. `14_create_job_run`

Day votes Durable Object: `docs/features/voto/migrations/dayvotes/01_create_day_votes`.

## Promote-time convention hint

The repo is greenfield, with no `migrations/` folder and no architecture-map yet.

- **D1:** Wrangler D1 migrations go in `migrations/NNNN_<name>.sql` and are applied with `wrangler d1 migrations apply`. The sequence starts at `0001`, and `implement` assigns the real numbers in ordinal order. Wrangler has no down step, so `implement` keeps each `.down.sql` beside it as a manual rollback script, for example in `migrations/rollback/`.
- **Durable Object:** this is not a Wrangler migration. The object runs its schema with `ctx.storage.sql.exec` in the constructor, guarded by a schema version kept in the object. Promote target: `src/adapters/dayvotes/schema.ts`.
- **Statements:** D1 migrations must not contain `BEGIN` or `COMMIT`. These files contain none.

## Conventions

These are greenfield choices, confirmed with the owner:

- TEXT UUID v7 ids, INTEGER epoch milliseconds, PT days as TEXT, money in minor units.
- `created_at` and `updated_at` on mutable tables.
- State columns instead of soft delete.
- CHECK constraints are on.

No deviations from these were made.

## Self-check

- **Naming:** snake_case singular tables and `idx_<table>_<purpose>` indexes, the same in all files. Pass.
- **Down reversibility:** all 15 ups were applied twice on SQLite 3 (idempotent), then all downs in reverse order left `sqlite_master` empty. The Day votes pair passed the same check. Pass.
- **FK indexes:** every `REFERENCES` column is the leading column of a full index, a UNIQUE key or the PK. This was checked with `pragma_foreign_key_list` and `pragma_index_info`. Pass.
- **Convention adherence:** every table follows the conventions above. Pass.
- **Behaviour spot-check:**
  - A second open launch of the same listing is refused, while a rejected one is allowed.
  - A blank ban evidence is refused.
  - A 71-character tagline is refused.
- **Fixed during the run:** `idx_launch_day_state` was first used for both `launch_day` and `launch`. SQLite index names are global, so the second one was silently skipped. The `launch_day` one is now `idx_launch_day_by_state`.

## Drift

N/A. There is no domain layer yet; the repo has docs only.

## Breaking changes

None. Every table is new.

## TBD

- `listing.name` 60-character limit (placeholder; the spec sets none).
- `listing_plan.name` 40-character limit (placeholder).
- `listing.category`: fixed list or free text.
- `award.place` 1 to 3: how many places an award has.
- `launch_result.rank` on ties (spec §8 open question).
- `job_run` retention, placeholder 90 days.

## Flags

- **Personal data:** `account.email` and `account.display_name` are personal data. `email` is used only for the ADR-0012 notices. The privacy note and deletion on request are not designed yet.
- **Paid-model rule:** "a paid pricing model needs at least one plan" crosses tables, so it is enforced in `domain/listing`, not in SQL.
- **Free plan:** D1's free storage of 5 GB total, 500 MB per database, is unverified against today's limits, as are the SAD §2 numbers.

Next stage: `/sdd:api voto`.
