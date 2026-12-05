-- The operator can hide a spot or reply, or ban its author, straight from the
-- normal post view. Those actions start from no report and no case: the
-- operator note, the ground and the target are the record of why.
ALTER TABLE moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_relationship_valid;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_relationship_valid
    CHECK (
        (action_type = 'hide_target' AND related_action_id IS NULL)
        OR
        (action_type = 'restore_target' AND related_action_id IS NOT NULL)
    );

-- An account action starts from a report, or from the spot or reply the
-- operator banned its author for. Exactly one of the two is recorded.
ALTER TABLE account_moderation_actions ALTER COLUMN report_id DROP NOT NULL;
ALTER TABLE account_moderation_actions ADD COLUMN IF NOT EXISTS content_type TEXT;
ALTER TABLE account_moderation_actions ADD COLUMN IF NOT EXISTS content_id TEXT;
ALTER TABLE account_moderation_actions
    DROP CONSTRAINT IF EXISTS account_moderation_actions_origin_valid;
ALTER TABLE account_moderation_actions ADD CONSTRAINT account_moderation_actions_origin_valid
    CHECK (
        (report_id IS NOT NULL AND content_type IS NULL AND content_id IS NULL)
        OR
        (report_id IS NULL
            AND content_type IN ('spot', 'reply')
            AND char_length(content_id) BETWEEN 1 AND 128)
    );

-- Same rules as 20261104000000, but a decision must carry the same origin as
-- its parent, compared NULL-safe now that report_id can be NULL.
CREATE OR REPLACE FUNCTION validate_account_moderation_action_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    parent_action account_moderation_actions%ROWTYPE;
    proposal_action account_moderation_actions%ROWTYPE;
    solo_restore BOOLEAN :=
        COALESCE(current_setting('bespotted.solo_restriction_restore', TRUE) = 'on', FALSE);
    solo_ban BOOLEAN :=
        COALESCE(current_setting('bespotted.solo_restriction_ban', TRUE) = 'on', FALSE);
BEGIN
    IF NEW.actor_user_id = NEW.target_user_id THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'account moderator cannot be the target';
    END IF;
    IF NEW.action_type = 'propose_restriction' THEN
        RETURN NEW;
    END IF;

    SELECT * INTO parent_action
    FROM account_moderation_actions
    WHERE id = NEW.related_action_id;
    IF NOT FOUND
       OR parent_action.target_user_id <> NEW.target_user_id
       OR parent_action.report_id IS DISTINCT FROM NEW.report_id
       OR parent_action.content_type IS DISTINCT FROM NEW.content_type
       OR parent_action.content_id IS DISTINCT FROM NEW.content_id THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'invalid account moderation action relationship';
    END IF;

    IF NEW.action_type IN ('activate_restriction', 'cancel_restriction') THEN
        IF parent_action.action_type <> 'propose_restriction' THEN
            RAISE EXCEPTION USING ERRCODE = '23514',
                MESSAGE = 'account decision must reference a proposal';
        END IF;
        IF NEW.action_type = 'activate_restriction'
           AND NOT solo_ban
           AND NEW.actor_user_id = parent_action.actor_user_id THEN
            RAISE EXCEPTION USING ERRCODE = '23514',
                MESSAGE = 'account activation requires a distinct reviewer';
        END IF;
        RETURN NEW;
    END IF;

    IF parent_action.action_type <> 'activate_restriction'
       OR (NOT solo_restore AND NEW.actor_user_id = parent_action.actor_user_id) THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'account restore requires an independent reviewer';
    END IF;
    SELECT * INTO proposal_action
    FROM account_moderation_actions
    WHERE id = parent_action.related_action_id
      AND action_type = 'propose_restriction';
    IF NOT FOUND
       OR proposal_action.target_user_id <> NEW.target_user_id
       OR proposal_action.report_id IS DISTINCT FROM NEW.report_id
       OR proposal_action.content_type IS DISTINCT FROM NEW.content_type
       OR proposal_action.content_id IS DISTINCT FROM NEW.content_id
       OR (NOT solo_restore AND NEW.actor_user_id = proposal_action.actor_user_id) THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'account restore must be independent from both reviewers';
    END IF;
    RETURN NEW;
END;
$$;
