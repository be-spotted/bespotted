ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'profiles_status_length' AND conrelid = 'user_profiles'::regclass
    ) THEN
        ALTER TABLE user_profiles ADD CONSTRAINT profiles_status_length
            CHECK (char_length(status) <= 80) NOT VALID;
    END IF;
END $$;

ALTER TABLE user_profiles VALIDATE CONSTRAINT profiles_status_length;
