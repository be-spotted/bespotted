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
       OR parent_action.report_id <> NEW.report_id THEN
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
       OR proposal_action.report_id <> NEW.report_id
       OR (NOT solo_restore AND NEW.actor_user_id = proposal_action.actor_user_id) THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'account restore must be independent from both reviewers';
    END IF;
    RETURN NEW;
END;
$$;
