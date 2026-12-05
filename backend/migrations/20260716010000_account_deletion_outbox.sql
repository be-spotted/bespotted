CREATE TABLE account_deletion_requests (
    user_id TEXT PRIMARY KEY,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    data_deleted_at TIMESTAMPTZ,
    identity_deleted_at TIMESTAMPTZ,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_error_code TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT account_deletion_user_bounded
        CHECK (char_length(user_id) BETWEEN 1 AND 128),
    CONSTRAINT account_deletion_attempts_nonnegative
        CHECK (attempts >= 0),
    CONSTRAINT account_deletion_error_code_bounded
        CHECK (
            last_error_code IS NULL
            OR (
                char_length(last_error_code) BETWEEN 1 AND 64
                AND last_error_code ~ '^[a-z0-9_]+$'
            )
        ),
    CONSTRAINT account_deletion_identity_after_data
        CHECK (identity_deleted_at IS NULL OR data_deleted_at IS NOT NULL)
);

CREATE INDEX account_deletion_requests_pending
    ON account_deletion_requests (next_attempt_at, requested_at)
    WHERE identity_deleted_at IS NULL;

CREATE OR REPLACE FUNCTION bespotted_account_is_restricted(candidate_user_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
    SELECT
        EXISTS (
            SELECT 1
            FROM user_account_states account
            WHERE account.user_id = candidate_user_id
              AND account.active_restriction_action_id IS NOT NULL
        )
        OR EXISTS (
            SELECT 1
            FROM account_deletion_requests deletion
            WHERE deletion.user_id = candidate_user_id
        );
$$;
