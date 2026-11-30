-- voto D1 catalog: 06_create_mention
CREATE TABLE IF NOT EXISTS mention (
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
CREATE INDEX IF NOT EXISTS idx_mention_listing_posted ON mention (listing_id, posted_at DESC);
