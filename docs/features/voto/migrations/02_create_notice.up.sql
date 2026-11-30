-- voto D1 catalog: 02_create_notice
CREATE TABLE IF NOT EXISTS notice (
  id          TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL REFERENCES account(id),
  kind        TEXT NOT NULL CHECK (kind IN ('ban', 'rejection', 'price_changed', 'appeal_outcome', 'report_outcome', 'claimed')),
  subject_id  TEXT,
  body        TEXT NOT NULL,
  emailed_at  INTEGER,
  read_at     INTEGER,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notice_account_unread ON notice (account_id, read_at, created_at);
