-- A post the local judge or OpenAI flags as a threat is published, and a case alerts the operators.
ALTER TABLE moderation_cases DROP CONSTRAINT IF EXISTS moderation_cases_source_allowed;
ALTER TABLE moderation_cases ADD CONSTRAINT moderation_cases_source_allowed
    CHECK (source IN ('automatic_block', 'moderation_unavailable', 'held_for_review', 'self_harm_alert', 'model_alert'));
