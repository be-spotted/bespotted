-- One emoji reaction per person per private message, from a fixed set.
CREATE TABLE IF NOT EXISTS direct_message_reactions (
    message_id TEXT NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    emoji TEXT NOT NULL CHECK (emoji IN ('heart', 'laugh', 'wow', 'sad', 'thumbs_up', 'fire')),
    created_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_message_reactions_user
    ON direct_message_reactions (user_id);

DROP TRIGGER IF EXISTS direct_message_reactions_restricted_write ON direct_message_reactions;
CREATE TRIGGER direct_message_reactions_restricted_write
    BEFORE INSERT OR UPDATE ON direct_message_reactions
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('user_id');
