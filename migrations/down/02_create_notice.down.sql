-- voto D1 catalog: undo 02_create_notice
DROP INDEX IF EXISTS idx_notice_account_unread;
DROP TABLE IF EXISTS notice;
