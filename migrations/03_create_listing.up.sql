-- voto D1 catalog: 03_create_listing
CREATE TABLE IF NOT EXISTS listing (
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
  updated_at           INTEGER NOT NULL,
  CHECK (website_url IS NOT NULL OR app_store_url IS NOT NULL),
  CHECK (offer_text IS NULL OR offer_ends_on IS NOT NULL),
  CHECK (origin = 'seed' OR maker_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_listing_maker ON listing (maker_id);
CREATE INDEX IF NOT EXISTS idx_listing_price_due ON listing (last_price_check_at) WHERE pricing_url IS NOT NULL;
