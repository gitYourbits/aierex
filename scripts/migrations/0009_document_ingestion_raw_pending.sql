-- Pending upload bytes for background extraction (API returns fast; worker runs OCR/indexing).
ALTER TABLE core_documents ADD COLUMN IF NOT EXISTS ingestion_raw_pending BYTEA;
