-- Held posts alert the operators, like reports and feedback. The alert points at
-- no spot and carries no content: the operator opens the automatic queue.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_spot_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_spot_check
    CHECK ((kind IN (
        'operator_report', 'operator_feedback', 'operator_held',
        'moderation_hidden', 'moderation_restored', 'moderation_approved'
    )) = (spot_id IS NULL));
