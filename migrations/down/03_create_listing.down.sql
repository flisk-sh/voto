-- voto D1 catalog: undo 03_create_listing
DROP INDEX IF EXISTS idx_listing_price_due;
DROP INDEX IF EXISTS idx_listing_maker;
DROP TABLE IF EXISTS listing;
