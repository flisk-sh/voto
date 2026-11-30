-- Generated from migrations/*.up.sql (bun run schema). Do not edit.
CREATE TABLE account (
  id                  TEXT PRIMARY KEY,
  provider            TEXT NOT NULL CHECK (provider IN ('github', 'google')),
  provider_user_id    TEXT NOT NULL,
  provider_created_at INTEGER NOT NULL,
  display_name        TEXT NOT NULL,
  avatar_url          TEXT,
  email               TEXT,
  active_days         INTEGER NOT NULL DEFAULT 0 CHECK (active_days >= 0),
  last_active_on      TEXT,
  state               TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'banned')),
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL,
  UNIQUE (provider, provider_user_id)
);

CREATE TABLE notice (
  id          TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL REFERENCES account(id),
  kind        TEXT NOT NULL CHECK (kind IN ('ban', 'rejection', 'price_changed', 'appeal_outcome', 'report_outcome', 'claimed')),
  subject_id  TEXT,
  body        TEXT NOT NULL,
  emailed_at  INTEGER,
  read_at     INTEGER,
  created_at  INTEGER NOT NULL
);

CREATE INDEX idx_notice_account_unread ON notice (account_id, read_at, created_at);

CREATE TABLE listing (
  id                   TEXT PRIMARY KEY,
  product_key          TEXT NOT NULL UNIQUE,
  maker_id             TEXT REFERENCES account(id),
  origin               TEXT NOT NULL CHECK (origin IN ('maker', 'seed')),
  name                 TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  tagline              TEXT NOT NULL CHECK (length(tagline) BETWEEN 1 AND 70),
  website_url          TEXT,
  app_store_url        TEXT,
  logo_url             TEXT,
  category             TEXT NOT NULL,
  kind                 TEXT NOT NULL CHECK (kind IN ('software', 'app', 'hardware', 'service')),
  platforms            TEXT NOT NULL DEFAULT '[]',
  pricing_model        TEXT NOT NULL CHECK (pricing_model IN ('free', 'freemium', 'subscription', 'one_time', 'quote')),
  free_trial_days      INTEGER CHECK (free_trial_days IS NULL OR free_trial_days > 0),
  offer_text           TEXT,
  offer_ends_on        TEXT,
  pricing_url          TEXT,
  refunds              TEXT,
  source_repo          TEXT,
  badge_verified_at    INTEGER,
  price_status         TEXT NOT NULL DEFAULT 'unchecked' CHECK (price_status IN ('unchecked', 'ok', 'changed', 'not_checked')),
  price_changed_on     TEXT,
  last_price_check_at  INTEGER,
  failed_price_reads   INTEGER NOT NULL DEFAULT 0 CHECK (failed_price_reads >= 0),
  created_at           INTEGER NOT NULL,
  updated_at           INTEGER NOT NULL, app_store_key TEXT,
  CHECK (website_url IS NOT NULL OR app_store_url IS NOT NULL),
  CHECK (offer_text IS NULL OR offer_ends_on IS NOT NULL),
  CHECK (origin = 'seed' OR maker_id IS NOT NULL)
);

CREATE INDEX idx_listing_maker ON listing (maker_id);

CREATE INDEX idx_listing_price_due ON listing (last_price_check_at) WHERE pricing_url IS NOT NULL;

CREATE TABLE listing_plan (
  id              TEXT PRIMARY KEY,
  listing_id      TEXT NOT NULL REFERENCES listing(id),
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  amount_minor    INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency        TEXT NOT NULL CHECK (length(currency) = 3),
  billing_period  TEXT NOT NULL CHECK (billing_period IN ('once', 'month', 'year')),
  position        INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  UNIQUE (listing_id, name, currency)
);

CREATE TABLE price_check (
  id          TEXT PRIMARY KEY,
  listing_id  TEXT NOT NULL REFERENCES listing(id),
  week        TEXT NOT NULL,
  outcome     TEXT NOT NULL CHECK (outcome IN ('match', 'changed', 'failed')),
  source      TEXT CHECK (source IS NULL OR source IN ('structured', 'ai')),
  found       TEXT,
  checked_at  INTEGER NOT NULL,
  UNIQUE (listing_id, week)
);

CREATE TABLE mention (
  id          TEXT PRIMARY KEY,
  listing_id  TEXT NOT NULL REFERENCES listing(id),
  source      TEXT NOT NULL,
  author      TEXT,
  title       TEXT,
  url         TEXT NOT NULL,
  posted_at   INTEGER NOT NULL,
  created_at  INTEGER NOT NULL,
  UNIQUE (listing_id, url)
);

CREATE INDEX idx_mention_listing_posted ON mention (listing_id, posted_at DESC);

CREATE TABLE claim (
  id          TEXT PRIMARY KEY,
  listing_id  TEXT NOT NULL REFERENCES listing(id),
  account_id  TEXT NOT NULL REFERENCES account(id),
  code        TEXT NOT NULL UNIQUE,
  state       TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'claimed', 'expired')),
  checked_at  INTEGER,
  claimed_at  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE INDEX idx_claim_listing_state ON claim (listing_id, state);

CREATE INDEX idx_claim_account ON claim (account_id);

CREATE TABLE launch_day (
  day              TEXT PRIMARY KEY,
  state            TEXT NOT NULL DEFAULT 'scheduled' CHECK (state IN ('scheduled', 'live', 'revealed', 'final')),
  launch_count     INTEGER NOT NULL DEFAULT 0 CHECK (launch_count >= 0),
  stars_frozen_at  INTEGER,
  revealed_at      INTEGER,
  corrected_at     INTEGER,
  correction_note  TEXT,
  final_at         INTEGER,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);

CREATE INDEX idx_launch_day_by_state ON launch_day (state, day);

CREATE TABLE launch (
  id             TEXT PRIMARY KEY,
  listing_id     TEXT NOT NULL REFERENCES listing(id),
  maker_id       TEXT NOT NULL REFERENCES account(id),
  day            TEXT NOT NULL REFERENCES launch_day(day),
  state          TEXT NOT NULL CHECK (state IN ('flagged', 'scheduled', 'rejected', 'live', 'revealed', 'pulled')),
  is_relaunch    INTEGER NOT NULL DEFAULT 0 CHECK (is_relaunch IN (0, 1)),
  spam_reason    TEXT,
  reject_reason  TEXT,
  stars_frozen   INTEGER CHECK (stars_frozen IS NULL OR stars_frozen >= 0),
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE UNIQUE INDEX uq_launch_listing_once ON launch (listing_id) WHERE is_relaunch = 0 AND state NOT IN ('rejected', 'pulled');

CREATE INDEX idx_launch_listing ON launch (listing_id);

CREATE INDEX idx_launch_day_state ON launch (day, state);

CREATE INDEX idx_launch_maker ON launch (maker_id, day);

CREATE TABLE launch_result (
  launch_id          TEXT PRIMARY KEY REFERENCES launch(id),
  day                TEXT NOT NULL REFERENCES launch_day(day),
  rank               INTEGER CHECK (rank IS NULL OR rank >= 1),
  score              INTEGER NOT NULL CHECK (score >= 0),
  votes_received     INTEGER NOT NULL CHECK (votes_received >= 0),
  nc_automated       INTEGER NOT NULL DEFAULT 0 CHECK (nc_automated >= 0),
  nc_coordinated     INTEGER NOT NULL DEFAULT 0 CHECK (nc_coordinated >= 0),
  nc_low_trust       INTEGER NOT NULL DEFAULT 0 CHECK (nc_low_trust >= 0),
  rules_version      TEXT NOT NULL,
  scored_at          INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

CREATE INDEX idx_launch_result_day_rank ON launch_result (day, rank);

CREATE TABLE award (
  id           TEXT PRIMARY KEY,
  period_kind  TEXT NOT NULL CHECK (period_kind IN ('day', 'week', 'month')),
  period_key   TEXT NOT NULL,
  place        INTEGER NOT NULL CHECK (place BETWEEN 1 AND 3),
  launch_id    TEXT NOT NULL REFERENCES launch(id),
  issued_at    INTEGER NOT NULL,
  UNIQUE (period_kind, period_key, place)
);

CREATE INDEX idx_award_launch ON award (launch_id);

CREATE TABLE mod_case (
  id               TEXT PRIMARY KEY,
  kind             TEXT NOT NULL CHECK (kind IN ('flagged_submission', 'report', 'appeal', 'relaunch_request', 'ban_review')),
  state            TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'decided')),
  listing_id       TEXT REFERENCES listing(id),
  launch_id        TEXT REFERENCES launch(id),
  opened_by        TEXT REFERENCES account(id),
  report_reason    TEXT CHECK (report_reason IS NULL OR report_reason IN ('spam', 'wrong', 'organized_votes')),
  note             TEXT,
  decision         TEXT CHECK (decision IS NULL OR decision IN ('approved', 'rejected', 'banned', 'upheld', 'dismissed')),
  decision_reason  TEXT,
  decided_by       TEXT REFERENCES account(id),
  decided_at       INTEGER,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  CHECK (kind <> 'report' OR report_reason IS NOT NULL),
  CHECK (state = 'open' OR (decision IS NOT NULL AND decided_by IS NOT NULL))
);

CREATE INDEX idx_mod_case_queue ON mod_case (state, kind, created_at);

CREATE INDEX idx_mod_case_listing ON mod_case (listing_id);

CREATE INDEX idx_mod_case_launch ON mod_case (launch_id);

CREATE INDEX idx_mod_case_opened_by ON mod_case (opened_by);

CREATE INDEX idx_mod_case_decided_by ON mod_case (decided_by);

CREATE TABLE ban (
  id          TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL REFERENCES account(id),
  case_id     TEXT NOT NULL REFERENCES mod_case(id),
  launch_id   TEXT NOT NULL REFERENCES launch(id),
  evidence    TEXT NOT NULL CHECK (length(trim(evidence)) > 0),
  state       TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'lifted')),
  lifted_at   INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE INDEX idx_ban_account_state ON ban (account_id, state);

CREATE INDEX idx_ban_case ON ban (case_id);

CREATE INDEX idx_ban_launch ON ban (launch_id);

CREATE TABLE "job_run" (
  id          TEXT PRIMARY KEY,
  job         TEXT NOT NULL CHECK (job IN ('day_start', 'stars_freeze', 'awards', 'price_check', 'mentions', 'seed', 'badge_recheck', 'reveal_handoff', 'seal_probe')),
  run_key     TEXT NOT NULL,
  state       TEXT NOT NULL CHECK (state IN ('running', 'done', 'failed', 'dead')),
  attempts    INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  cursor      TEXT,
  last_error  TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE (job, run_key)
);

CREATE INDEX idx_job_run_retry ON job_run (state, updated_at) WHERE state = 'failed';

CREATE UNIQUE INDEX uq_listing_app_store_key ON listing (app_store_key) WHERE app_store_key IS NOT NULL;

CREATE TABLE import_hit (
  id          TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL,
  hit_at      INTEGER NOT NULL
);

CREATE INDEX idx_import_hit_account ON import_hit (account_id, hit_at);

CREATE INDEX idx_import_hit_time ON import_hit (hit_at);
