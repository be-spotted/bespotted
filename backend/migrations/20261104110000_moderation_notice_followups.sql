-- An operator can hold back the author notice for a hide (safety cases). The
-- choice and the operator are kept on the append-only action row.
ALTER TABLE moderation_actions
    ADD COLUMN IF NOT EXISTS author_notice_suppressed BOOLEAN NOT NULL DEFAULT FALSE;

-- An approved notice points at its moderation case (target_type 'case'), so it
-- can show the approved text and how long the approval lasts.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_moderation_target_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_moderation_target_check
    CHECK (
        CASE
            WHEN kind IN ('moderation_hidden', 'moderation_restored')
                THEN target_type IN ('spot', 'reply') AND target_id IS NOT NULL
            WHEN kind = 'moderation_approved'
                THEN target_type = 'case' AND target_id IS NOT NULL
            ELSE target_type IS NULL AND target_id IS NULL
        END
        AND (target_id IS NULL OR char_length(target_id) BETWEEN 1 AND 128)
    );

-- A restricted author must be able to mark a moderation notice read.
DROP TRIGGER IF EXISTS notifications_restricted_write ON notifications;
CREATE TRIGGER notifications_restricted_write
    BEFORE UPDATE OF read_at ON notifications
    FOR EACH ROW
    WHEN (OLD.kind NOT IN ('moderation_hidden', 'moderation_restored', 'moderation_approved'))
    EXECUTE FUNCTION reject_restricted_account_write('user_id');
