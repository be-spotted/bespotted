-- Texts published while the moderation judge (the owner's PC) did not answer.
-- A worker asks the judge again once it is back, then removes the row. The
-- text is kept, not a post id: the row is written before the post is stored.
CREATE TABLE IF NOT EXISTS moderation_judge_backlog (
    id TEXT PRIMARY KEY,
    actor_user_id TEXT NOT NULL,
    subject_type TEXT NOT NULL CHECK (subject_type IN ('spot', 'reply')),
    subject_id TEXT,
    field TEXT CHECK (field IS NULL OR field IN ('caption', 'topics', 'meetup_at')),
    content TEXT NOT NULL CHECK (length(content) > 0),
    content_hash TEXT NOT NULL CHECK (length(content_hash) = 64),
    queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS moderation_judge_backlog_dedup
    ON moderation_judge_backlog (
        actor_user_id, subject_type, (COALESCE(field, '')), content_hash
    );

CREATE INDEX IF NOT EXISTS idx_moderation_judge_backlog_queued_at
    ON moderation_judge_backlog (queued_at, id);
