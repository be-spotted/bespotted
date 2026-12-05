-- Moderation lab: operator watch cases, judge notes, eval runs and their audit.

CREATE TABLE IF NOT EXISTS moderation_lab_settings (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    notes_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    watch_cases_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO moderation_lab_settings (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS moderation_watch_cases (
    id TEXT PRIMARY KEY CHECK (char_length(id) BETWEEN 1 AND 64),
    text TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 1000),
    expect TEXT NOT NULL CHECK (expect IN ('stop', 'publish')),
    note TEXT NOT NULL CHECK (char_length(note) BETWEEN 1 AND 300 AND note !~ '[[:cntrl:]]'),
    kind TEXT NOT NULL DEFAULT 'spot' CHECK (kind IN ('spot', 'reply')),
    anonymous BOOLEAN NOT NULL DEFAULT FALSE,
    revision INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_moderation_watch_cases_created
    ON moderation_watch_cases (created_at DESC, id);

CREATE TABLE IF NOT EXISTS moderation_judge_notes (
    id BIGSERIAL PRIMARY KEY,
    lines JSONB NOT NULL CHECK (jsonb_typeof(lines) = 'array'),
    status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'retired', 'discarded')),
    previous_id BIGINT REFERENCES moderation_judge_notes(id),
    eval_run_id TEXT,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    activated_by TEXT,
    activated_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_moderation_judge_notes_one_active
    ON moderation_judge_notes ((TRUE)) WHERE status = 'active';
CREATE UNIQUE INDEX IF NOT EXISTS idx_moderation_judge_notes_one_draft
    ON moderation_judge_notes ((TRUE)) WHERE status = 'draft';

CREATE TABLE IF NOT EXISTS moderation_eval_runs (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL CHECK (status IN ('running', 'done', 'failed', 'interrupted', 'cancelled')),
    started_by TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    cancel_requested BOOLEAN NOT NULL DEFAULT FALSE,
    notes_id BIGINT REFERENCES moderation_judge_notes(id),
    draft_notes_id BIGINT REFERENCES moderation_judge_notes(id),
    versions JSONB NOT NULL DEFAULT '{}'::jsonb,
    total INTEGER NOT NULL DEFAULT 0,
    done INTEGER NOT NULL DEFAULT 0,
    summary JSONB,
    results JSONB,
    error TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_moderation_eval_runs_one_running
    ON moderation_eval_runs ((TRUE)) WHERE status = 'running';
CREATE INDEX IF NOT EXISTS idx_moderation_eval_runs_started
    ON moderation_eval_runs (started_at DESC, id);

CREATE TABLE IF NOT EXISTS moderation_lab_audit (
    id BIGSERIAL PRIMARY KEY,
    actor_user_id TEXT NOT NULL CHECK (char_length(actor_user_id) BETWEEN 1 AND 128),
    action TEXT NOT NULL CHECK (action IN (
        'watch_case_create', 'watch_case_update', 'watch_case_delete',
        'notes_draft_save', 'notes_draft_discard', 'notes_activate', 'notes_restore',
        'settings_update', 'eval_start', 'eval_cancel'
    )),
    target_id TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_moderation_lab_audit_created
    ON moderation_lab_audit (created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION reject_moderation_lab_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'moderation_lab_audit is append-only';
END;
$$;

DROP TRIGGER IF EXISTS moderation_lab_audit_append_only ON moderation_lab_audit;
CREATE TRIGGER moderation_lab_audit_append_only
    BEFORE UPDATE OR DELETE ON moderation_lab_audit
    FOR EACH ROW EXECUTE FUNCTION reject_moderation_lab_audit_mutation();
