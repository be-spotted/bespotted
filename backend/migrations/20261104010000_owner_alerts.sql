-- Operator alerts ("new report", "new feedback") are notifications that point
-- at no spot and carry no content, so spot_id becomes optional for them only.
ALTER TABLE notifications ALTER COLUMN spot_id DROP NOT NULL;

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_spot_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_spot_check
    CHECK ((kind IN ('operator_report', 'operator_feedback')) = (spot_id IS NULL));
