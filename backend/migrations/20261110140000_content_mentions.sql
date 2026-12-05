-- An @handle in a caption or a reply that resolved to a profile when it was
-- written. The text keeps the handle; this row says who it pointed at, so a
-- later handle change does not move the link to someone else.
CREATE TABLE IF NOT EXISTS content_mentions (
    spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    reply_id TEXT REFERENCES replies(id) ON DELETE CASCADE,
    target_id TEXT GENERATED ALWAYS AS (COALESCE(reply_id, spot_id)) STORED,
    mentioned_user_id TEXT NOT NULL,
    handle TEXT NOT NULL CHECK (char_length(handle) BETWEEN 3 AND 20),
    position SMALLINT NOT NULL CHECK (position BETWEEN 0 AND 4),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (target_id, mentioned_user_id)
);

CREATE INDEX IF NOT EXISTS idx_content_mentions_user
    ON content_mentions (mentioned_user_id);
CREATE INDEX IF NOT EXISTS idx_content_mentions_spot
    ON content_mentions (spot_id);
CREATE INDEX IF NOT EXISTS idx_content_mentions_reply
    ON content_mentions (reply_id) WHERE reply_id IS NOT NULL;

-- The mentions of one spot caption or reply as the API returns them. A viewer
-- who blocked, or is blocked by, the mentioned person gets plain text.
CREATE OR REPLACE FUNCTION bespotted_mentions_json(p_target_id TEXT, p_viewer_id TEXT)
RETURNS JSON
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(
        json_agg(
            json_build_object('handle', m.handle, 'userId', m.mentioned_user_id)
            ORDER BY m.position
        ),
        '[]'::json
    )
    FROM content_mentions m
    JOIN user_profiles up ON up.user_id = m.mentioned_user_id
    WHERE m.target_id = p_target_id
      AND m.mentioned_user_id NOT IN (SELECT user_id FROM bespotted_restricted_accounts)
      AND (p_viewer_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = p_viewer_id AND b.blocked_id = m.mentioned_user_id)
             OR (b.blocker_id = m.mentioned_user_id AND b.blocked_id = p_viewer_id)
      ))
$$;
