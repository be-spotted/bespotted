-- A post the local judge reads as a real crisis waits for a person; the case alerts at once.
ALTER TABLE moderation_cases DROP CONSTRAINT IF EXISTS moderation_cases_source_allowed;
ALTER TABLE moderation_cases ADD CONSTRAINT moderation_cases_source_allowed
    CHECK (source IN ('automatic_block', 'moderation_unavailable', 'held_for_review', 'self_harm_alert', 'model_alert', 'crisis_held'));
