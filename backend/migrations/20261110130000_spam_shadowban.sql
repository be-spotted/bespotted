-- A shadowban hides an account's spots and replies from everyone else while the
-- account keeps working and is not told. DSA article 17(1) waives the statement
-- of reasons only for deceptive high-volume commercial content, so a shadowban
-- is recorded with reason 'spam' and every other ground stays a ban. Both kinds
-- share the action log and the active restriction pointer, so restore lifts
-- either one and an account carries at most one of them.
ALTER TABLE account_moderation_actions
    ADD COLUMN IF NOT EXISTS restriction_kind TEXT NOT NULL DEFAULT 'ban';
ALTER TABLE account_moderation_actions
    DROP CONSTRAINT IF EXISTS account_moderation_actions_kind_valid;
ALTER TABLE account_moderation_actions ADD CONSTRAINT account_moderation_actions_kind_valid
    CHECK (
        restriction_kind = 'ban'
        OR (restriction_kind = 'shadow'
            AND (action_type = 'restore_account' OR reason = 'spam'))
    );

-- A decision keeps the kind of its proposal. Restore rows are not checked, so a
-- previous binary, which writes the default kind, can still lift a shadowban.
CREATE OR REPLACE FUNCTION validate_account_restriction_kind()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.action_type IN ('activate_restriction', 'cancel_restriction')
       AND EXISTS (
            SELECT 1 FROM account_moderation_actions proposal
            WHERE proposal.id = NEW.related_action_id
              AND proposal.restriction_kind <> NEW.restriction_kind
       ) THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'account decision must keep the proposal restriction kind';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS account_moderation_actions_validate_kind ON account_moderation_actions;
CREATE TRIGGER account_moderation_actions_validate_kind
    BEFORE INSERT ON account_moderation_actions
    FOR EACH ROW EXECUTE FUNCTION validate_account_restriction_kind();

-- Bans keep every write and read restriction. A shadowed account is left out of
-- this set, so it can still write and see its own content.
CREATE OR REPLACE VIEW bespotted_restricted_accounts AS
    SELECT account.user_id
    FROM user_account_states account
    JOIN account_moderation_actions activation
      ON activation.id = account.active_restriction_action_id
    WHERE activation.restriction_kind = 'ban'
    UNION ALL
    SELECT deletion.user_id
    FROM account_deletion_requests deletion;

-- Reads hide these authors from every viewer except the author and the operator,
-- with the same NOT NULL rule as bespotted_restricted_accounts.
CREATE OR REPLACE VIEW bespotted_shadowed_accounts AS
    SELECT account.user_id
    FROM user_account_states account
    JOIN account_moderation_actions activation
      ON activation.id = account.active_restriction_action_id
    WHERE activation.restriction_kind = 'shadow';
