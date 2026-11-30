-- voto D1 catalog: undo 07_create_claim
DROP INDEX IF EXISTS idx_claim_account;
DROP INDEX IF EXISTS idx_claim_listing_state;
DROP TABLE IF EXISTS claim;
