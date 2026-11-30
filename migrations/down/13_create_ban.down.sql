-- voto D1 catalog: undo 13_create_ban
DROP INDEX IF EXISTS idx_ban_launch;
DROP INDEX IF EXISTS idx_ban_case;
DROP INDEX IF EXISTS idx_ban_account_state;
DROP TABLE IF EXISTS ban;
