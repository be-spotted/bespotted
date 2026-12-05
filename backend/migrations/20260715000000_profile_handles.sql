ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS handle TEXT;

SELECT set_config('bespotted.restriction_bypass', 'on', TRUE);

UPDATE user_profiles
SET handle = 'u_' || substr(md5(user_id), 1, 18)
WHERE handle IS NULL;

SELECT set_config('bespotted.restriction_bypass', 'off', TRUE);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'profiles_handle_format'
          AND conrelid = 'user_profiles'::regclass
    ) THEN
        ALTER TABLE user_profiles
            ADD CONSTRAINT profiles_handle_format CHECK (
                handle IS NULL OR (
                    char_length(handle) BETWEEN 3 AND 20
                    AND handle = lower(handle)
                    AND handle ~ '^[a-z][a-z0-9_]*$'
                )
            ) NOT VALID;
    END IF;
END $$;

ALTER TABLE user_profiles VALIDATE CONSTRAINT profiles_handle_format;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_profiles_handle_unique
    ON user_profiles (lower(handle))
    WHERE handle IS NOT NULL;
