-- voto D1 catalog: 05_create_price_check
CREATE TABLE IF NOT EXISTS price_check (
  id          TEXT PRIMARY KEY,
  listing_id  TEXT NOT NULL REFERENCES listing(id),
  week        TEXT NOT NULL,
  outcome     TEXT NOT NULL CHECK (outcome IN ('match', 'changed', 'failed')),
  source      TEXT CHECK (source IS NULL OR source IN ('structured', 'ai')),
  found       TEXT,
  checked_at  INTEGER NOT NULL,
  UNIQUE (listing_id, week)
);
