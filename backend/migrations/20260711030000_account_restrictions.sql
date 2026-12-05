CREATE TABLE account_moderation_actions (
    id TEXT PRIMARY KEY,
    action_type TEXT NOT NULL,
    target_user_id TEXT NOT NULL,
    report_id TEXT NOT NULL,
    actor_user_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    note TEXT NOT NULL,
    related_action_id TEXT REFERENCES account_moderation_actions(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT account_moderation_actions_type_allowed
        CHECK (action_type IN (
            'propose_restriction',
            'activate_restriction',
            'cancel_restriction',
            'restore_account'
        )),
    CONSTRAINT account_moderation_actions_target_bounded
        CHECK (char_length(target_user_id) BETWEEN 1 AND 128),
    CONSTRAINT account_moderation_actions_report_bounded
        CHECK (char_length(report_id) BETWEEN 1 AND 128),
    CONSTRAINT account_moderation_actions_actor_bounded
        CHECK (char_length(actor_user_id) BETWEEN 1 AND 128),
    CONSTRAINT account_moderation_actions_reason_bounded
        CHECK (char_length(reason) BETWEEN 1 AND 240 AND reason !~ '[[:cntrl:]]'),
    CONSTRAINT account_moderation_actions_note_bounded
        CHECK (char_length(note) BETWEEN 1 AND 500 AND note !~ '[[:cntrl:]]'),
    CONSTRAINT account_moderation_actions_relationship_valid
        CHECK (
            (action_type = 'propose_restriction' AND related_action_id IS NULL)
            OR
            (action_type IN ('activate_restriction', 'cancel_restriction', 'restore_account')
             AND related_action_id IS NOT NULL)
        )
);

CREATE UNIQUE INDEX account_moderation_actions_one_child
    ON account_moderation_actions (related_action_id)
    WHERE related_action_id IS NOT NULL;
CREATE INDEX account_moderation_actions_target_history
    ON account_moderation_actions (target_user_id, created_at DESC, id DESC);
CREATE INDEX account_moderation_actions_report_history
    ON account_moderation_actions (report_id, created_at ASC, id ASC);

CREATE TABLE user_account_states (
    user_id TEXT PRIMARY KEY,
    pending_restriction_action_id TEXT
        REFERENCES account_moderation_actions(id) ON DELETE RESTRICT,
    active_restriction_action_id TEXT
        REFERENCES account_moderation_actions(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_account_states_user_bounded
        CHECK (char_length(user_id) BETWEEN 1 AND 128),
    CONSTRAINT user_account_states_restriction_state_valid
        CHECK (
            pending_restriction_action_id IS NULL
            OR active_restriction_action_id IS NULL
        )
);

INSERT INTO user_account_states (user_id)
SELECT DISTINCT user_id
FROM (
    SELECT user_id FROM user_profiles
    UNION ALL SELECT author_id FROM spots
    UNION ALL SELECT author_id FROM replies
    UNION ALL SELECT user_id FROM likes
    UNION ALL SELECT user_id FROM spot_saves
    UNION ALL SELECT user_id FROM reply_likes
    UNION ALL SELECT follower_id FROM follows
    UNION ALL SELECT following_id FROM follows
    UNION ALL SELECT blocker_id FROM blocks
    UNION ALL SELECT blocked_id FROM blocks
    UNION ALL SELECT reporter_user_id FROM reports
    UNION ALL SELECT target_id FROM reports WHERE target_type = 'user'
    UNION ALL SELECT user_id FROM notifications
    UNION ALL SELECT actor_id FROM notifications
    UNION ALL SELECT user_id FROM legal_acceptances
    UNION ALL SELECT user_id FROM rate_limit_events
) known_users
WHERE user_id IS NOT NULL
  AND char_length(user_id) BETWEEN 1 AND 128
ON CONFLICT (user_id) DO NOTHING;

CREATE OR REPLACE FUNCTION bespotted_account_is_restricted(candidate_user_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM user_account_states account
        WHERE account.user_id = candidate_user_id
          AND account.active_restriction_action_id IS NOT NULL
    );
$$;

CREATE OR REPLACE FUNCTION reject_restricted_account_write()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    actor_user_id TEXT;
BEGIN
    IF current_setting('bespotted.restriction_bypass', TRUE) = 'on' THEN
        RETURN COALESCE(NEW, OLD);
    END IF;
    -- Foreign-key cascades remove interactions as part of an allowed parent
    -- deletion; they are not a new action initiated by the interaction owner.
    IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
        RETURN OLD;
    END IF;

    actor_user_id := COALESCE(to_jsonb(NEW), to_jsonb(OLD)) ->> TG_ARGV[0];
    IF actor_user_id IS NULL OR actor_user_id = '' THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    PERFORM pg_advisory_xact_lock(
        hashtextextended('bespotted-account:' || actor_user_id, 0)
    );
    IF bespotted_account_is_restricted(actor_user_id) THEN
        RAISE EXCEPTION USING
            ERRCODE = 'P0001',
            MESSAGE = 'bespotted_account_restricted';
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION reject_account_moderation_action_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'account_moderation_actions is append-only';
END;
$$;

CREATE OR REPLACE FUNCTION validate_account_moderation_action_insert()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    parent_action account_moderation_actions%ROWTYPE;
    proposal_action account_moderation_actions%ROWTYPE;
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
           AND NEW.actor_user_id = parent_action.actor_user_id THEN
            RAISE EXCEPTION USING ERRCODE = '23514',
                MESSAGE = 'account activation requires a distinct reviewer';
        END IF;
        RETURN NEW;
    END IF;

    IF parent_action.action_type <> 'activate_restriction'
       OR NEW.actor_user_id = parent_action.actor_user_id THEN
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
       OR NEW.actor_user_id = proposal_action.actor_user_id THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'account restore must be independent from both reviewers';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION validate_user_account_state()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'user_account_states rows cannot be deleted';
    END IF;
    IF NEW.pending_restriction_action_id IS NOT NULL
       AND NOT EXISTS (
            SELECT 1 FROM account_moderation_actions action
            WHERE action.id = NEW.pending_restriction_action_id
              AND action.action_type = 'propose_restriction'
              AND action.target_user_id = NEW.user_id
       ) THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'invalid pending account restriction pointer';
    END IF;
    IF NEW.active_restriction_action_id IS NOT NULL
       AND NOT EXISTS (
            SELECT 1 FROM account_moderation_actions action
            WHERE action.id = NEW.active_restriction_action_id
              AND action.action_type = 'activate_restriction'
              AND action.target_user_id = NEW.user_id
       ) THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            MESSAGE = 'invalid active account restriction pointer';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER account_moderation_actions_validate_insert
    BEFORE INSERT ON account_moderation_actions
    FOR EACH ROW EXECUTE FUNCTION validate_account_moderation_action_insert();

CREATE TRIGGER account_moderation_actions_append_only
    BEFORE UPDATE OR DELETE ON account_moderation_actions
    FOR EACH ROW EXECUTE FUNCTION reject_account_moderation_action_mutation();
CREATE TRIGGER user_account_states_validate
    BEFORE INSERT OR UPDATE OR DELETE ON user_account_states
    FOR EACH ROW EXECUTE FUNCTION validate_user_account_state();

CREATE TRIGGER user_profiles_restricted_write
    BEFORE INSERT OR UPDATE OR DELETE ON user_profiles
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('user_id');
CREATE TRIGGER spots_restricted_write
    BEFORE INSERT OR DELETE OR UPDATE OF caption, topics, is_meetup, meetup_at,
        image_url, media_kind, media_url, media_mime, author_name, author_avatar,
        expires_at, visibility ON spots
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('author_id');
CREATE TRIGGER replies_restricted_write
    BEFORE INSERT OR DELETE OR UPDATE OF parent_reply_id, author_name, body ON replies
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('author_id');
CREATE TRIGGER likes_restricted_write
    BEFORE INSERT OR DELETE ON likes
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('user_id');
CREATE TRIGGER spot_saves_restricted_write
    BEFORE INSERT OR DELETE ON spot_saves
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('user_id');
CREATE TRIGGER reply_likes_restricted_write
    BEFORE INSERT OR DELETE ON reply_likes
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('user_id');
CREATE TRIGGER follows_restricted_write
    BEFORE INSERT OR DELETE ON follows
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('follower_id');
CREATE TRIGGER blocks_restricted_write
    BEFORE INSERT OR DELETE ON blocks
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('blocker_id');
CREATE TRIGGER legal_acceptances_restricted_write
    BEFORE INSERT OR UPDATE OR DELETE ON legal_acceptances
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('user_id');
CREATE TRIGGER notifications_restricted_write
    BEFORE UPDATE OF read_at ON notifications
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('user_id');
