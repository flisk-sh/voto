-- voto D1 catalog: undo 08_create_launch_day
DROP INDEX IF EXISTS idx_launch_day_by_state;
DROP TABLE IF EXISTS launch_day;
