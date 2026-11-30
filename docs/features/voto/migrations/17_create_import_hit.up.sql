-- voto D1 catalog: 17_create_import_hit (review finding 47: imports are rate limited per person and for the whole site)
CREATE TABLE import_hit (
  id          TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL,
  hit_at      INTEGER NOT NULL
);

CREATE INDEX idx_import_hit_account ON import_hit (account_id, hit_at);

CREATE INDEX idx_import_hit_time ON import_hit (hit_at);
