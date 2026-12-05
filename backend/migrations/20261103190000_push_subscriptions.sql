CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
    token TEXT NOT NULL UNIQUE CHECK (char_length(token) BETWEEN 1 AND 1024),
    p256dh TEXT CHECK (p256dh IS NULL OR char_length(p256dh) <= 128),
    auth TEXT CHECK (auth IS NULL OR char_length(auth) <= 64),
    locale TEXT NOT NULL DEFAULT 'pl' CHECK (locale IN ('pl', 'en')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((platform = 'web') = (p256dh IS NOT NULL AND auth IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
    ON push_subscriptions (user_id, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS push_outbox (
    notification_id TEXT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    subscription_id TEXT NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (notification_id, subscription_id)
);

CREATE INDEX IF NOT EXISTS idx_push_outbox_due ON push_outbox (next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_push_outbox_subscription ON push_outbox (subscription_id);

CREATE TABLE IF NOT EXISTS push_receipts (
    ticket_id TEXT PRIMARY KEY,
    subscription_id TEXT NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    checked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_push_receipts_created ON push_receipts (created_at);
CREATE INDEX IF NOT EXISTS idx_push_receipts_subscription ON push_receipts (subscription_id);

CREATE OR REPLACE FUNCTION bespotted_enqueue_notification_push() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO push_outbox (notification_id, subscription_id)
    SELECT NEW.id, ps.id FROM push_subscriptions ps WHERE ps.user_id = NEW.user_id
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notifications_enqueue_push ON notifications;
CREATE TRIGGER notifications_enqueue_push
    AFTER INSERT ON notifications
    FOR EACH ROW EXECUTE FUNCTION bespotted_enqueue_notification_push();
