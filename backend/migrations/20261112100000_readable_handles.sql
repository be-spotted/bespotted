-- unaccent is a trusted extension, so the database owner may create it. Test
-- schemas migrate in parallel and race on it; the loser has nothing left to do.
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA public;
EXCEPTION WHEN unique_violation OR duplicate_object THEN
    NULL;
END $$;

-- Lowercase without accents, so "lukasz" finds "Łukasz". Schema-qualified so
-- it does not depend on the caller's search_path.
CREATE OR REPLACE FUNCTION bespotted_fold(value TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT lower(public.unaccent('public.unaccent'::regdictionary, value))
$$;

-- "Jan Kowalski" becomes jan_kowalski. NULL when the name leaves nothing that
-- fits the handle grammar.
CREATE OR REPLACE FUNCTION bespotted_handle_base(name TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT NULLIF(
        rtrim(
            left(
                regexp_replace(
                    regexp_replace(bespotted_fold(COALESCE(name, '')), '[^a-z0-9]+', '_', 'g'),
                    '^[^a-z]+',
                    ''
                ),
                20
            ),
            '_'
        ),
        ''
    )
$$;

-- A free handle for the name: the base, then base2, base3 and so on. A handle
-- the owner already holds counts as free. Mirrors validate_profile_handle: the
-- reserved names and the u_ prefix fall back to "spotter".
CREATE OR REPLACE FUNCTION bespotted_generated_handle(name TEXT, owner TEXT)
RETURNS TEXT
LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    base TEXT := bespotted_handle_base(name);
    candidate TEXT;
    suffix TEXT;
    attempt INTEGER := 1;
BEGIN
    IF base IS NULL
        OR char_length(base) < 3
        OR starts_with(base, 'u_')
        OR base IN (
            'admin', 'administrator', 'anonimowy', 'anonymous', 'api', 'bespotted',
            'help', 'legal', 'moderator', 'privacy', 'support'
        )
    THEN
        base := 'spotter';
    END IF;
    candidate := base;
    WHILE EXISTS (
        SELECT 1 FROM user_profiles
        WHERE lower(handle) = candidate AND user_id IS DISTINCT FROM owner
    ) LOOP
        attempt := attempt + 1;
        suffix := CASE
            WHEN attempt <= 50 THEN attempt::TEXT
            ELSE (100000 + floor(random() * 900000))::BIGINT::TEXT
        END;
        candidate := rtrim(left(base, 20 - char_length(suffix)), '_') || suffix;
    END LOOP;
    RETURN candidate;
END $$;

CREATE OR REPLACE FUNCTION bespotted_default_profile_handle()
RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    NEW.handle := bespotted_generated_handle(NEW.display_name, NEW.user_id);
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS user_profiles_default_handle ON user_profiles;
CREATE TRIGGER user_profiles_default_handle
    BEFORE INSERT OR UPDATE ON user_profiles
    FOR EACH ROW
    WHEN (NEW.handle IS NULL)
    EXECUTE FUNCTION bespotted_default_profile_handle();

-- Nobody could pick a u_ handle, so every u_ handle is the random default.
-- Mentions point at user ids, so renaming keeps old mentions linked. One row
-- at a time, so each new handle is taken before the next one is chosen.
SELECT set_config('bespotted.restriction_bypass', 'on', TRUE);

DO $$
DECLARE
    profile RECORD;
BEGIN
    FOR profile IN
        SELECT user_id, display_name
        FROM user_profiles
        WHERE handle IS NULL OR handle ~ '^u_[0-9a-f]{18}$'
        ORDER BY updated_at, user_id
    LOOP
        UPDATE user_profiles
        SET handle = bespotted_generated_handle(profile.display_name, profile.user_id)
        WHERE user_id = profile.user_id;
    END LOOP;
END $$;

SELECT set_config('bespotted.restriction_bypass', 'off', TRUE);
