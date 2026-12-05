-- DSA Art. 17: a hide records the ground the author is told. The rule is one
-- category of Terms section 05, or illegal_content with a short legal basis.
-- automated_detection says whether an automatic alert, not a person, found the
-- content. Hides recorded before this keep NULL.
ALTER TABLE moderation_actions ADD COLUMN IF NOT EXISTS rule TEXT;
ALTER TABLE moderation_actions ADD COLUMN IF NOT EXISTS legal_basis TEXT;
ALTER TABLE moderation_actions
    ADD COLUMN IF NOT EXISTS automated_detection BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_ground_valid;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_ground_valid
    CHECK (
        (rule IS NULL OR rule IN (
            'child_safety', 'threats_harassment', 'self_harm_encouragement',
            'sexual_fraud_impersonation', 'paid_sex', 'illegal_goods',
            'academic_cheating', 'gambling', 'health_misinformation', 'spam',
            'exposing_people', 'sensitive_data', 'rights_infringement',
            'illegal_content'
        ))
        AND (legal_basis IS NULL
            OR (char_length(legal_basis) BETWEEN 3 AND 300 AND legal_basis !~ '[[:cntrl:]]'))
        AND (rule IS DISTINCT FROM 'illegal_content' OR legal_basis IS NOT NULL)
        AND (action_type = 'hide_target' OR rule IS NULL)
    );
-- Every new hide states its rule. NOT VALID keeps the old hides as they are.
ALTER TABLE moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_hide_has_rule;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_hide_has_rule
    CHECK (action_type <> 'hide_target' OR rule IS NOT NULL) NOT VALID;
