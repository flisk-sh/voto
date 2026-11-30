-- voto D1 catalog: undo 12_create_mod_case
DROP INDEX IF EXISTS idx_mod_case_decided_by;
DROP INDEX IF EXISTS idx_mod_case_opened_by;
DROP INDEX IF EXISTS idx_mod_case_launch;
DROP INDEX IF EXISTS idx_mod_case_listing;
DROP INDEX IF EXISTS idx_mod_case_queue;
DROP TABLE IF EXISTS mod_case;
