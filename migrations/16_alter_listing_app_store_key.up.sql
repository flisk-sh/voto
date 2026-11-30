-- voto D1 catalog: 16_alter_listing_app_store_key (review finding 33: a product is also known by its app store page, whatever its website)
ALTER TABLE listing ADD COLUMN app_store_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_listing_app_store_key ON listing (app_store_key) WHERE app_store_key IS NOT NULL;
