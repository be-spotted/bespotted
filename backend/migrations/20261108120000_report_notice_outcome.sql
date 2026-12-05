-- DSA Art. 16: a report can explain why the content is illegal or breaks the
-- rules. A report of illegal content also records when the reporter confirmed
-- it is made in good faith. Both are cleared like the reason when an account
-- is deleted.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS details TEXT;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS illegal BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS good_faith_confirmed_at TIMESTAMPTZ;
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_details_bounded;
ALTER TABLE reports ADD CONSTRAINT reports_details_bounded
    CHECK (details IS NULL OR char_length(details) BETWEEN 1 AND 1000);
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_illegal_good_faith;
ALTER TABLE reports ADD CONSTRAINT reports_illegal_good_faith
    CHECK (NOT illegal OR good_faith_confirmed_at IS NOT NULL);

-- DSA Art. 16(5): the reporter hears the outcome. The notice points at the
-- report, never at the author.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_spot_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_spot_check
    CHECK ((kind IN (
        'operator_report', 'operator_feedback', 'operator_held',
        'moderation_hidden', 'moderation_restored', 'moderation_approved',
        'report_outcome'
    )) = (spot_id IS NULL));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_moderation_target_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_moderation_target_check
    CHECK (
        CASE
            WHEN kind IN ('moderation_hidden', 'moderation_restored')
                THEN target_type IN ('spot', 'reply') AND target_id IS NOT NULL
            WHEN kind = 'moderation_approved'
                THEN target_type = 'case' AND target_id IS NOT NULL
            WHEN kind = 'report_outcome'
                THEN target_type = 'report' AND target_id IS NOT NULL
            ELSE target_type IS NULL AND target_id IS NULL
        END
        AND (target_id IS NULL OR char_length(target_id) BETWEEN 1 AND 128)
    );

DROP TRIGGER IF EXISTS notifications_restricted_write ON notifications;
CREATE TRIGGER notifications_restricted_write
    BEFORE UPDATE OF read_at ON notifications
    FOR EACH ROW
    WHEN (OLD.kind NOT IN (
        'moderation_hidden', 'moderation_restored', 'moderation_approved', 'report_outcome'
    ))
    EXECUTE FUNCTION reject_restricted_account_write('user_id');
