ALTER TABLE spots ADD COLUMN IF NOT EXISTS submit_fingerprint TEXT;

CREATE INDEX IF NOT EXISTS idx_spots_author_submit_fingerprint
    ON spots (author_id, submit_fingerprint, created_at DESC)
    WHERE submit_fingerprint IS NOT NULL;
