-- voto D1 catalog: 04_create_listing_plan
CREATE TABLE IF NOT EXISTS listing_plan (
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
