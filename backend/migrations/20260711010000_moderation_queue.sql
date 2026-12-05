ALTER TABLE reports ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE reports ADD COLUMN IF NOT EXISTS reviewer_user_id TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS reviewer_note TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'reports_status_allowed' AND conrelid = 'reports'::regclass
    ) THEN
        ALTER TABLE reports ADD CONSTRAINT reports_status_allowed
            CHECK (status IN ('pending', 'reviewing', 'actioned', 'dismissed')) NOT VALID;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'reports_reviewer_note_length' AND conrelid = 'reports'::regclass
    ) THEN
        ALTER TABLE reports ADD CONSTRAINT reports_reviewer_note_length
            CHECK (reviewer_note IS NULL OR char_length(reviewer_note) <= 500) NOT VALID;
    END IF;
END $$;

ALTER TABLE reports VALIDATE CONSTRAINT reports_status_allowed;
ALTER TABLE reports VALIDATE CONSTRAINT reports_reviewer_note_length;

WITH ranked_active AS (
    SELECT
        id,
        row_number() OVER (
            PARTITION BY reporter_user_id, target_type, target_id
            ORDER BY created_at ASC, id ASC
        ) AS duplicate_rank
    FROM reports
    WHERE status IN ('pending', 'reviewing')
)
UPDATE reports report
SET
    status = 'dismissed',
    reviewed_at = COALESCE(report.reviewed_at, NOW()),
    reviewer_note = COALESCE(report.reviewer_note, 'Duplicate consolidated during migration.'),
    updated_at = NOW()
FROM ranked_active ranked
WHERE report.id = ranked.id
  AND ranked.duplicate_rank > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_reports_active_reporter_target
    ON reports (reporter_user_id, target_type, target_id)
    WHERE status IN ('pending', 'reviewing');

CREATE INDEX IF NOT EXISTS idx_reports_queue_status_created
    ON reports (status, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS idx_reports_target_history
    ON reports (target_type, target_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_reports_reviewer_activity
    ON reports (reviewer_user_id, updated_at DESC)
    WHERE reviewer_user_id IS NOT NULL;
