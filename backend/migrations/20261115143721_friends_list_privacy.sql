-- Whether other people may see this account's friends, following and
-- followers lists. Off: a friend sees only mutual friends, anyone else nothing.
ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS public_friends_list BOOLEAN NOT NULL DEFAULT TRUE;

CREATE OR REPLACE FUNCTION bespotted_are_friends(first_user_id TEXT, second_user_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
    SELECT first_user_id <> second_user_id
        AND EXISTS (
            SELECT 1 FROM follows
            WHERE follower_id = first_user_id AND following_id = second_user_id
        )
        AND EXISTS (
            SELECT 1 FROM follows
            WHERE follower_id = second_user_id AND following_id = first_user_id
        )
        AND NOT EXISTS (
            SELECT 1 FROM blocks
            WHERE (blocker_id = first_user_id AND blocked_id = second_user_id)
               OR (blocker_id = second_user_id AND blocked_id = first_user_id)
        )
        AND NOT bespotted_account_is_restricted(first_user_id)
        AND NOT bespotted_account_is_restricted(second_user_id);
$$;

-- What a viewer may see of a profile's people lists: 'all', 'mutual' (only
-- people who are friends of the viewer too) or 'none'.
CREATE OR REPLACE FUNCTION bespotted_people_list_access(viewer_id TEXT, profile_id TEXT)
RETURNS TEXT
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $$
    SELECT CASE
        WHEN viewer_id = profile_id THEN 'all'
        WHEN COALESCE(
            (SELECT public_friends_list FROM user_profiles WHERE user_id = profile_id),
            TRUE
        ) THEN 'all'
        WHEN bespotted_are_friends(viewer_id, profile_id) THEN 'mutual'
        ELSE 'none'
    END;
$$;
