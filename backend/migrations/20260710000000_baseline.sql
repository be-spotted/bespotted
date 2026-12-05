CREATE TABLE IF NOT EXISTS user_profiles (
    user_id TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT 'Dołączam właśnie do Bespotted.',
    avatar_url TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS spots (
    id TEXT PRIMARY KEY,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    caption TEXT NOT NULL CHECK (length(caption) BETWEEN 1 AND 280),
    topics TEXT NOT NULL DEFAULT '',
    is_meetup BOOLEAN NOT NULL DEFAULT FALSE,
    meetup_at TEXT,
    image_url TEXT,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_avatar TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '3 days'),
    visibility TEXT NOT NULL DEFAULT 'public'
);

CREATE TABLE IF NOT EXISTS spot_topics (
    spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    PRIMARY KEY (spot_id, topic)
);

CREATE TABLE IF NOT EXISTS likes (
    spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (spot_id, user_id)
);

CREATE TABLE IF NOT EXISTS spot_saves (
    spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (spot_id, user_id)
);

CREATE TABLE IF NOT EXISTS replies (
    id TEXT PRIMARY KEY,
    spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    parent_reply_id TEXT REFERENCES replies(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 280),
    created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS reply_likes (
    reply_id TEXT NOT NULL REFERENCES replies(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (reply_id, user_id)
);

CREATE TABLE IF NOT EXISTS follows (
    follower_id TEXT NOT NULL,
    following_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (follower_id, following_id)
);

CREATE TABLE IF NOT EXISTS blocks (
    blocker_id TEXT NOT NULL,
    blocked_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    reporter_user_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 240),
    created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    read_at TIMESTAMPTZ,
    UNIQUE (user_id, spot_id, kind)
);

CREATE TABLE IF NOT EXISTS legal_acceptances (
    user_id TEXT PRIMARY KEY,
    accepted_at TIMESTAMPTZ NOT NULL,
    legal_version TEXT NOT NULL,
    privacy_version TEXT NOT NULL,
    age_confirmed BOOLEAN NOT NULL,
    minimum_age INTEGER NOT NULL DEFAULT 16,
    locale TEXT,
    updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limit_events (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);

-- Upgrade schemas created by prototype releases before migrations existed.
ALTER TABLE spots ADD COLUMN IF NOT EXISTS topics TEXT NOT NULL DEFAULT '';
ALTER TABLE spots ADD COLUMN IF NOT EXISTS is_meetup BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE spots ADD COLUMN IF NOT EXISTS meetup_at TEXT;
ALTER TABLE spots ADD COLUMN IF NOT EXISTS author_avatar TEXT;
ALTER TABLE spots ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '3 days');
ALTER TABLE spots ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public';
ALTER TABLE replies ADD COLUMN IF NOT EXISTS parent_reply_id TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT 'Dołączam właśnie do Bespotted.';
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;
ALTER TABLE legal_acceptances ADD COLUMN IF NOT EXISTS minimum_age INTEGER NOT NULL DEFAULT 16;
ALTER TABLE legal_acceptances ADD COLUMN IF NOT EXISTS locale TEXT;

CREATE INDEX IF NOT EXISTS idx_spots_created_at ON spots (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_spots_expires_at ON spots (expires_at);
CREATE INDEX IF NOT EXISTS idx_spots_visibility ON spots (visibility);
CREATE INDEX IF NOT EXISTS idx_spots_author_created_at ON spots (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_spots_is_meetup ON spots (is_meetup);
CREATE INDEX IF NOT EXISTS idx_spot_topics_topic_spot ON spot_topics (topic, spot_id);
CREATE INDEX IF NOT EXISTS idx_spot_topics_spot ON spot_topics (spot_id);
CREATE INDEX IF NOT EXISTS idx_likes_spot ON likes (spot_id);
CREATE INDEX IF NOT EXISTS idx_spot_saves_spot ON spot_saves (spot_id);
CREATE INDEX IF NOT EXISTS idx_spot_saves_user_created_at ON spot_saves (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_replies_spot ON replies (spot_id);
CREATE INDEX IF NOT EXISTS idx_replies_parent ON replies (parent_reply_id, created_at);
CREATE INDEX IF NOT EXISTS idx_replies_author_created_at ON replies (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reply_likes_reply ON reply_likes (reply_id);
CREATE INDEX IF NOT EXISTS idx_follows_follower_following ON follows (follower_id, following_id);
CREATE INDEX IF NOT EXISTS idx_follows_following_follower ON follows (following_id, follower_id);
CREATE INDEX IF NOT EXISTS idx_blocks_blocker_blocked ON blocks (blocker_id, blocked_id);
CREATE INDEX IF NOT EXISTS idx_blocks_blocked_blocker ON blocks (blocked_id, blocker_id);
CREATE INDEX IF NOT EXISTS idx_reports_reporter_created_at ON reports (reporter_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created_at ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id, read_at) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_spot ON notifications (spot_id);
CREATE INDEX IF NOT EXISTS idx_legal_acceptances_updated_at ON legal_acceptances (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_rate_limit_events_user_action_created ON rate_limit_events (user_id, action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rate_limit_events_created ON rate_limit_events (created_at);

INSERT INTO spot_topics (spot_id, topic)
SELECT DISTINCT
    spots.id,
    lower(trim(BOTH '#' FROM btrim(topic)))
FROM spots
CROSS JOIN LATERAL unnest(string_to_array(spots.topics, ',')) AS topic
WHERE btrim(topic) <> ''
  AND trim(BOTH '#' FROM btrim(topic)) <> ''
ON CONFLICT DO NOTHING;
