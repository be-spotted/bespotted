-- btree_gist is a trusted extension, so the database owner may create it. Test
-- schemas migrate in parallel and race on it; the loser has nothing left to do.
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS btree_gist SCHEMA public;
EXCEPTION WHEN unique_violation OR duplicate_object THEN
    NULL;
END $$;

-- Expired posts stay in the table for their author's profile, so the location
-- index alone hands every post ever made in an area to the feed, which then
-- throws most of them away. With the expiry in the index they are skipped
-- inside it.
CREATE INDEX IF NOT EXISTS idx_spots_location_expiry_gist
    ON spots USING GIST (point(longitude, latitude), expires_at);
DROP INDEX IF EXISTS idx_spots_location_gist;

-- The same definition as idx_spots_active_created_id.
DROP INDEX IF EXISTS idx_spots_moderation_visible;
