ALTER TABLE user_profiles ALTER COLUMN bio SET DEFAULT '';

UPDATE user_profiles
SET bio = ''
WHERE bio = 'Dołączam właśnie do Bespotted.';
