-- voto D1 catalog: 13_create_ban
CREATE TABLE IF NOT EXISTS ban (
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
CREATE INDEX IF NOT EXISTS idx_ban_account_state ON ban (account_id, state);
CREATE INDEX IF NOT EXISTS idx_ban_case ON ban (case_id);
CREATE INDEX IF NOT EXISTS idx_ban_launch ON ban (launch_id);
