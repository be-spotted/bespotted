-- DSA Art. 17: a ban tells the account holder why. The proposal and the
-- activation carry the same ground as a content hide: one rule of Terms
-- section 05, or illegal_content with a short legal basis, and whether an
-- automatic alert found it. The existing reason column is the one or two line
-- statement of facts the account holder sees. Bans recorded before this keep
-- NULL and are shown without a rule or facts.
ALTER TABLE account_moderation_actions ADD COLUMN IF NOT EXISTS rule TEXT;
ALTER TABLE account_moderation_actions ADD COLUMN IF NOT EXISTS legal_basis TEXT;
ALTER TABLE account_moderation_actions
    ADD COLUMN IF NOT EXISTS automated_detection BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE account_moderation_actions
    DROP CONSTRAINT IF EXISTS account_moderation_actions_ground_valid;
ALTER TABLE account_moderation_actions ADD CONSTRAINT account_moderation_actions_ground_valid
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
        AND (action_type IN ('propose_restriction', 'activate_restriction') OR rule IS NULL)
        AND (restriction_kind <> 'shadow' OR rule IS NULL OR rule = 'spam')
    );
-- Every new ban states its rule. The table is append-only, so NOT VALID only
-- spares the bans recorded before this.
ALTER TABLE account_moderation_actions
    DROP CONSTRAINT IF EXISTS account_moderation_actions_ban_has_rule;
ALTER TABLE account_moderation_actions ADD CONSTRAINT account_moderation_actions_ban_has_rule
    CHECK (
        restriction_kind <> 'ban'
        OR action_type NOT IN ('propose_restriction', 'activate_restriction')
        OR rule IS NOT NULL
    ) NOT VALID;

-- The activation states what the proposal stated.
CREATE OR REPLACE FUNCTION validate_account_restriction_ground()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.action_type = 'activate_restriction'
       AND EXISTS (
            SELECT 1 FROM account_moderation_actions proposal
            WHERE proposal.id = NEW.related_action_id
              AND (proposal.rule IS DISTINCT FROM NEW.rule
                   OR proposal.legal_basis IS DISTINCT FROM NEW.legal_basis
                   OR proposal.automated_detection <> NEW.automated_detection
                   OR proposal.reason <> NEW.reason)
       ) THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'account activation must keep the proposal statement';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS account_moderation_actions_validate_ground ON account_moderation_actions;
CREATE TRIGGER account_moderation_actions_validate_ground
    BEFORE INSERT ON account_moderation_actions
    FOR EACH ROW EXECUTE FUNCTION validate_account_restriction_ground();

-- The account holder hears about a ban and its lifting. The notice points at
-- the account action. A shadowban sends nothing.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_spot_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_spot_check
    CHECK ((kind IN (
        'operator_report', 'operator_feedback', 'operator_held',
        'moderation_hidden', 'moderation_restored', 'moderation_approved',
        'report_outcome', 'account_restricted', 'account_restored'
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
            WHEN kind IN ('account_restricted', 'account_restored')
                THEN target_type = 'account_action' AND target_id IS NOT NULL
            ELSE target_type IS NULL AND target_id IS NULL
        END
        AND (target_id IS NULL OR char_length(target_id) BETWEEN 1 AND 128)
    );

DROP TRIGGER IF EXISTS notifications_restricted_write ON notifications;
CREATE TRIGGER notifications_restricted_write
    BEFORE UPDATE OF read_at ON notifications
    FOR EACH ROW
    WHEN (OLD.kind NOT IN (
        'moderation_hidden', 'moderation_restored', 'moderation_approved', 'report_outcome',
        'account_restricted', 'account_restored'
    ))
    EXECUTE FUNCTION reject_restricted_account_write('user_id');
