-- voto D1 catalog: undo 09_create_launch
DROP INDEX IF EXISTS idx_launch_maker;
DROP INDEX IF EXISTS idx_launch_day_state;
DROP INDEX IF EXISTS idx_launch_listing;
DROP INDEX IF EXISTS uq_launch_listing_once;
DROP TABLE IF EXISTS launch;
