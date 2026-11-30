-- voto D1 catalog: 01_create_account
CREATE TABLE IF NOT EXISTS account (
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
