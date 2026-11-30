-- voto D1 catalog: 09_create_launch
CREATE TABLE IF NOT EXISTS launch (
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
CREATE UNIQUE INDEX IF NOT EXISTS uq_launch_listing_once ON launch (listing_id) WHERE is_relaunch = 0 AND state NOT IN ('rejected', 'pulled');
CREATE INDEX IF NOT EXISTS idx_launch_listing ON launch (listing_id);
CREATE INDEX IF NOT EXISTS idx_launch_day_state ON launch (day, state);
CREATE INDEX IF NOT EXISTS idx_launch_maker ON launch (maker_id, day);
