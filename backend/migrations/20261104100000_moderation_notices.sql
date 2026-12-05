-- Moderation notices tell an author that moderation hid, restored or approved
-- something of theirs. They point at no spot (so the follow-list query and
-- older apps never see them) and keep only a target reference, never reporter,
-- reason, moderator or content.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS target_type TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS target_id TEXT;

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_spot_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_spot_check
    CHECK ((kind IN (
        'operator_report', 'operator_feedback',
        'moderation_hidden', 'moderation_restored', 'moderation_approved'
    )) = (spot_id IS NULL));

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_moderation_target_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_moderation_target_check
    CHECK (
        (kind IN ('moderation_hidden', 'moderation_restored')) = (target_id IS NOT NULL)
        AND (target_type IS NULL) = (target_id IS NULL)
        AND (target_type IS NULL OR target_type IN ('spot', 'reply'))
        AND (target_id IS NULL OR char_length(target_id) BETWEEN 1 AND 128)
    );
