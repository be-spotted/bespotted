DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'spots_author_name_length' AND conrelid = 'spots'::regclass
    ) THEN
        ALTER TABLE spots ADD CONSTRAINT spots_author_name_length
            CHECK (char_length(btrim(author_name)) BETWEEN 1 AND 64) NOT VALID;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'replies_author_name_length' AND conrelid = 'replies'::regclass
    ) THEN
        ALTER TABLE replies ADD CONSTRAINT replies_author_name_length
            CHECK (char_length(btrim(author_name)) BETWEEN 1 AND 64) NOT VALID;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'profiles_display_name_length' AND conrelid = 'user_profiles'::regclass
    ) THEN
        ALTER TABLE user_profiles ADD CONSTRAINT profiles_display_name_length
            CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 64) NOT VALID;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'profiles_bio_length' AND conrelid = 'user_profiles'::regclass
    ) THEN
        ALTER TABLE user_profiles ADD CONSTRAINT profiles_bio_length
            CHECK (char_length(bio) <= 240) NOT VALID;
    END IF;
END $$;

ALTER TABLE spots VALIDATE CONSTRAINT spots_author_name_length;
ALTER TABLE replies VALIDATE CONSTRAINT replies_author_name_length;
ALTER TABLE user_profiles VALIDATE CONSTRAINT profiles_display_name_length;
ALTER TABLE user_profiles VALIDATE CONSTRAINT profiles_bio_length;
