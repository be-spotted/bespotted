-- A published alert case points at the spot or reply it let through, so the
-- operator can hide that target straight from the case. The type is the case's
-- subject_type. A new spot has no id when its text is checked, so the link is
-- set in the same transaction that stores the spot or reply.
ALTER TABLE moderation_cases ADD COLUMN IF NOT EXISTS target_id TEXT;
ALTER TABLE moderation_cases DROP CONSTRAINT IF EXISTS moderation_cases_target_valid;
ALTER TABLE moderation_cases ADD CONSTRAINT moderation_cases_target_valid
    CHECK (
        target_id IS NULL
        OR (subject_type IN ('spot', 'reply') AND char_length(target_id) BETWEEN 1 AND 128)
    );

-- A hide now starts from a report or from a moderation case.
ALTER TABLE moderation_actions ADD COLUMN IF NOT EXISTS case_id TEXT;
ALTER TABLE moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_case_id_bounded;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_case_id_bounded
    CHECK (case_id IS NULL OR char_length(case_id) BETWEEN 1 AND 128);
ALTER TABLE moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_relationship_valid;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_relationship_valid
    CHECK (
        (action_type = 'hide_target'
            AND (report_id IS NOT NULL OR case_id IS NOT NULL)
            AND related_action_id IS NULL)
        OR
        (action_type = 'restore_target' AND related_action_id IS NOT NULL)
    );
