-- voto D1 catalog: undo 16_alter_listing_app_store_key
DROP INDEX IF EXISTS uq_listing_app_store_key;
ALTER TABLE listing DROP COLUMN app_store_key;
