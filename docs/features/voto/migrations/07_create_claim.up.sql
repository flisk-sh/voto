-- voto D1 catalog: 07_create_claim
CREATE TABLE IF NOT EXISTS claim (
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
CREATE INDEX IF NOT EXISTS idx_claim_listing_state ON claim (listing_id, state);
CREATE INDEX IF NOT EXISTS idx_claim_account ON claim (account_id);
