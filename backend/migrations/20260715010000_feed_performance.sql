-- PostgreSQL's built-in point type supports GiST nearest-neighbour scans.
-- This keeps the deployment lightweight while avoiding a full spots-table
-- sort for every location-aware feed request.
CREATE INDEX IF NOT EXISTS idx_spots_location_gist
    ON spots USING GIST (point(longitude, latitude));

CREATE INDEX IF NOT EXISTS idx_spots_active_created_id
    ON spots (created_at DESC, id)
    WHERE moderation_hidden_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_likes_user_spot
    ON likes (user_id, spot_id);

CREATE INDEX IF NOT EXISTS idx_replies_visible_spot
    ON replies (spot_id)
    WHERE moderation_hidden_at IS NULL;
