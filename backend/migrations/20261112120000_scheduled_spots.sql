-- Posts waiting for their publish time. A row becomes a spot only when the
-- worker publishes it, so no feed, map, profile or share query can show it early.
CREATE TABLE IF NOT EXISTS scheduled_spots (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    caption TEXT NOT NULL CHECK (length(caption) BETWEEN 1 AND 280),
    topics TEXT NOT NULL DEFAULT '',
    is_meetup BOOLEAN NOT NULL DEFAULT FALSE,
    meetup_at TEXT,
    image_url TEXT,
    media_kind TEXT,
    media_url TEXT,
    media_mime TEXT,
    is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
    visibility TEXT NOT NULL DEFAULT 'public',
    ttl_hours BIGINT NOT NULL CHECK (ttl_hours > 0),
    submit_fingerprint TEXT NOT NULL,
    alert_case_ids TEXT[] NOT NULL DEFAULT '{}',
    -- Model alerts this post opened itself, with the time each was opened. Only
    -- these are removed again if the post is cancelled or dropped.
    opened_alert_case_ids TEXT[] NOT NULL DEFAULT '{}',
    opened_alert_cases_at TIMESTAMPTZ[] NOT NULL DEFAULT '{}',
    publish_at TIMESTAMPTZ NOT NULL,
    publish_attempts INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (NOT is_anonymous OR visibility = 'public'),
    CHECK (cardinality(opened_alert_case_ids) = cardinality(opened_alert_cases_at))
);

CREATE INDEX IF NOT EXISTS idx_scheduled_spots_publish_at
    ON scheduled_spots (publish_at, id);
CREATE INDEX IF NOT EXISTS idx_scheduled_spots_author
    ON scheduled_spots (author_id, publish_at);
