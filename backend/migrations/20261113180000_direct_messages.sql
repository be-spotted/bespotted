-- Private messages between two people. One conversation row per pair.
CREATE TABLE IF NOT EXISTS direct_conversations (
    id TEXT PRIMARY KEY,
    -- Who wrote first, and who was written to.
    requester_id TEXT NOT NULL,
    recipient_id TEXT NOT NULL CHECK (recipient_id <> requester_id),
    -- NULL while the first message waits for the recipient: a message request.
    accepted_at TIMESTAMPTZ,
    -- The recipient put the request away. The requester still sees it waiting
    -- and cannot write again, so declining ends the contact quietly.
    declined_at TIMESTAMPTZ,
    requester_read_at TIMESTAMPTZ,
    recipient_read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_direct_conversations_pair
    ON direct_conversations (LEAST(requester_id, recipient_id), GREATEST(requester_id, recipient_id));
CREATE INDEX IF NOT EXISTS idx_direct_conversations_requester
    ON direct_conversations (requester_id);
CREATE INDEX IF NOT EXISTS idx_direct_conversations_recipient
    ON direct_conversations (recipient_id);

CREATE TABLE IF NOT EXISTS direct_messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES direct_conversations(id) ON DELETE CASCADE,
    sender_id TEXT NOT NULL,
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
    -- The post this message answers, when it was written from that post.
    spot_id TEXT REFERENCES spots(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_direct_messages_conversation
    ON direct_messages (conversation_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_direct_messages_sender ON direct_messages (sender_id);
CREATE INDEX IF NOT EXISTS idx_direct_messages_spot
    ON direct_messages (spot_id) WHERE spot_id IS NOT NULL;

-- Insert only: a conversation delete must still cascade over a restricted sender.
DROP TRIGGER IF EXISTS direct_messages_restricted_write ON direct_messages;
CREATE TRIGGER direct_messages_restricted_write
    BEFORE INSERT ON direct_messages
    FOR EACH ROW EXECUTE FUNCTION reject_restricted_account_write('sender_id');

-- Who may start a conversation with this person.
ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS message_policy TEXT NOT NULL DEFAULT 'everyone';
ALTER TABLE user_profiles DROP CONSTRAINT IF EXISTS user_profiles_message_policy_check;
ALTER TABLE user_profiles ADD CONSTRAINT user_profiles_message_policy_check
    CHECK (message_policy IN ('everyone', 'following', 'nobody'));

-- A reported private message is a report about its sender. The operator cannot
-- open a conversation, so the report carries a copy of each reported message.
ALTER TABLE reports ADD COLUMN IF NOT EXISTS evidence TEXT;
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_evidence_length;
ALTER TABLE reports ADD CONSTRAINT reports_evidence_length
    CHECK (evidence IS NULL OR char_length(evidence) <= 4000);
