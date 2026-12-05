-- What happened to the sign-in provider picture of this profile. NULL means it
-- was never looked at, so only those rows are copied, and a picture the person
-- removed or declined is never brought back.
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS sign_in_avatar TEXT;

ALTER TABLE user_profiles DROP CONSTRAINT IF EXISTS user_profiles_sign_in_avatar_check;
ALTER TABLE user_profiles ADD CONSTRAINT user_profiles_sign_in_avatar_check CHECK (
    sign_in_avatar IS NULL OR sign_in_avatar IN (
        'imported', 'placeholder', 'declined', 'removed', 'rejected', 'unavailable'
    )
);
