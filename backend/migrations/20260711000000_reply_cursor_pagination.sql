CREATE INDEX IF NOT EXISTS idx_replies_spot_root_cursor
    ON replies (spot_id, created_at, id)
    WHERE parent_reply_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_replies_parent_cursor
    ON replies (parent_reply_id, created_at, id)
    WHERE parent_reply_id IS NOT NULL;
