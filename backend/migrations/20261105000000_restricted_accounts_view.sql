-- Reads filter every like, save, reply and spot against this set. It stays small,
-- so one hashed NOT IN per query replaces a function call per row, which the
-- planner cannot inline. The function reads the same view so both stay in step.
-- Read paths must only compare NOT NULL columns against it: NOT IN is NULL for a
-- NULL value once the set has rows.
CREATE INDEX IF NOT EXISTS idx_user_account_states_active_restriction
    ON user_account_states (user_id)
    WHERE active_restriction_action_id IS NOT NULL;

CREATE OR REPLACE VIEW bespotted_restricted_accounts AS
    SELECT account.user_id
    FROM user_account_states account
    WHERE account.active_restriction_action_id IS NOT NULL
    UNION ALL
    SELECT deletion.user_id
    FROM account_deletion_requests deletion;

CREATE OR REPLACE FUNCTION bespotted_account_is_restricted(candidate_user_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM bespotted_restricted_accounts restricted
        WHERE restricted.user_id = candidate_user_id
    );
$$;
