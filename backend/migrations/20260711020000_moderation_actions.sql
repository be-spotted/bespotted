CREATE TABLE IF NOT EXISTS moderation_actions (
    id TEXT PRIMARY KEY,
    action_type TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    report_id TEXT,
    actor_user_id TEXT NOT NULL,
    note TEXT NOT NULL,
    related_action_id TEXT REFERENCES moderation_actions(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT moderation_actions_type_allowed
        CHECK (action_type IN ('hide_target', 'restore_target')),
    CONSTRAINT moderation_actions_target_type_allowed
        CHECK (target_type IN ('spot', 'reply')),
    CONSTRAINT moderation_actions_target_id_bounded
        CHECK (char_length(target_id) BETWEEN 1 AND 128),
    CONSTRAINT moderation_actions_report_id_bounded
        CHECK (report_id IS NULL OR char_length(report_id) BETWEEN 1 AND 128),
    CONSTRAINT moderation_actions_actor_bounded
        CHECK (char_length(actor_user_id) BETWEEN 1 AND 128),
    CONSTRAINT moderation_actions_note_bounded
        CHECK (char_length(note) BETWEEN 1 AND 500 AND note !~ '[[:cntrl:]]'),
    CONSTRAINT moderation_actions_relationship_valid
        CHECK (
            (action_type = 'hide_target' AND report_id IS NOT NULL AND related_action_id IS NULL)
            OR
            (action_type = 'restore_target' AND related_action_id IS NOT NULL)
        )
);

ALTER TABLE spots ADD COLUMN IF NOT EXISTS moderation_hidden_at TIMESTAMPTZ;
ALTER TABLE spots ADD COLUMN IF NOT EXISTS moderation_hidden_by_action_id TEXT;
ALTER TABLE replies ADD COLUMN IF NOT EXISTS moderation_hidden_at TIMESTAMPTZ;
ALTER TABLE replies ADD COLUMN IF NOT EXISTS moderation_hidden_by_action_id TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'spots_moderation_hidden_state_valid'
          AND conrelid = 'spots'::regclass
    ) THEN
        ALTER TABLE spots ADD CONSTRAINT spots_moderation_hidden_state_valid
            CHECK (
                (moderation_hidden_at IS NULL AND moderation_hidden_by_action_id IS NULL)
                OR
                (moderation_hidden_at IS NOT NULL AND moderation_hidden_by_action_id IS NOT NULL)
            ) NOT VALID;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'replies_moderation_hidden_state_valid'
          AND conrelid = 'replies'::regclass
    ) THEN
        ALTER TABLE replies ADD CONSTRAINT replies_moderation_hidden_state_valid
            CHECK (
                (moderation_hidden_at IS NULL AND moderation_hidden_by_action_id IS NULL)
                OR
                (moderation_hidden_at IS NOT NULL AND moderation_hidden_by_action_id IS NOT NULL)
            ) NOT VALID;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'spots_moderation_hidden_action_fk'
          AND conrelid = 'spots'::regclass
    ) THEN
        ALTER TABLE spots ADD CONSTRAINT spots_moderation_hidden_action_fk
            FOREIGN KEY (moderation_hidden_by_action_id)
            REFERENCES moderation_actions(id) ON DELETE RESTRICT NOT VALID;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'replies_moderation_hidden_action_fk'
          AND conrelid = 'replies'::regclass
    ) THEN
        ALTER TABLE replies ADD CONSTRAINT replies_moderation_hidden_action_fk
            FOREIGN KEY (moderation_hidden_by_action_id)
            REFERENCES moderation_actions(id) ON DELETE RESTRICT NOT VALID;
    END IF;
END $$;

ALTER TABLE spots VALIDATE CONSTRAINT spots_moderation_hidden_state_valid;
ALTER TABLE replies VALIDATE CONSTRAINT replies_moderation_hidden_state_valid;
ALTER TABLE spots VALIDATE CONSTRAINT spots_moderation_hidden_action_fk;
ALTER TABLE replies VALIDATE CONSTRAINT replies_moderation_hidden_action_fk;

CREATE UNIQUE INDEX IF NOT EXISTS idx_moderation_actions_one_restore_per_hide
    ON moderation_actions (related_action_id)
    WHERE action_type = 'restore_target';
CREATE INDEX IF NOT EXISTS idx_moderation_actions_target_history
    ON moderation_actions (target_type, target_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_moderation_actions_report_history
    ON moderation_actions (report_id, created_at ASC, id ASC)
    WHERE report_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_spots_moderation_visible
    ON spots (created_at DESC, id)
    WHERE moderation_hidden_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_replies_moderation_visible
    ON replies (spot_id, parent_reply_id, created_at, id)
    WHERE moderation_hidden_at IS NULL;

CREATE OR REPLACE FUNCTION reject_moderation_action_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'moderation_actions is append-only';
END;
$$;

DROP TRIGGER IF EXISTS moderation_actions_append_only ON moderation_actions;
CREATE TRIGGER moderation_actions_append_only
    BEFORE UPDATE OR DELETE ON moderation_actions
    FOR EACH ROW EXECUTE FUNCTION reject_moderation_action_mutation();
