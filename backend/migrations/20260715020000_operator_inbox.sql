CREATE TABLE moderation_cases (
    id TEXT PRIMARY KEY,
    actor_user_id TEXT NOT NULL,
    subject_type TEXT NOT NULL,
    subject_id TEXT,
    field TEXT,
    content TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    source TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    reviewer_user_id TEXT,
    reviewer_note TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT moderation_cases_subject_allowed
        CHECK (subject_type IN ('spot', 'reply', 'profile')),
    CONSTRAINT moderation_cases_source_allowed
        CHECK (source IN ('automatic_block', 'moderation_unavailable')),
    CONSTRAINT moderation_cases_status_allowed
        CHECK (status IN ('pending', 'reviewing', 'approved', 'confirmed')),
    CONSTRAINT moderation_cases_content_bounded
        CHECK (length(content) BETWEEN 1 AND 2000),
    CONSTRAINT moderation_cases_hash_valid
        CHECK (length(content_hash) = 64),
    CONSTRAINT moderation_cases_note_bounded
        CHECK (reviewer_note IS NULL OR length(reviewer_note) <= 500),
    CONSTRAINT moderation_cases_review_state_valid CHECK (
        (status IN ('pending', 'reviewing') AND reviewed_at IS NULL)
        OR (status IN ('approved', 'confirmed') AND reviewed_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX moderation_cases_active_dedup
    ON moderation_cases (
        actor_user_id,
        subject_type,
        COALESCE(subject_id, ''),
        COALESCE(field, ''),
        content_hash
    )
    WHERE status IN ('pending', 'reviewing');
CREATE INDEX moderation_cases_queue
    ON moderation_cases (status, created_at ASC, id ASC);
CREATE INDEX moderation_cases_override
    ON moderation_cases (actor_user_id, subject_type, content_hash, reviewed_at DESC)
    WHERE status = 'approved';

CREATE TABLE feedback_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    category TEXT NOT NULL,
    message TEXT NOT NULL,
    app_version TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    reviewer_user_id TEXT,
    reviewer_note TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT feedback_items_category_allowed
        CHECK (category IN ('bug', 'idea', 'other')),
    CONSTRAINT feedback_items_message_bounded
        CHECK (length(message) BETWEEN 3 AND 2000),
    CONSTRAINT feedback_items_version_bounded
        CHECK (app_version IS NULL OR length(app_version) <= 64),
    CONSTRAINT feedback_items_status_allowed
        CHECK (status IN ('pending', 'reviewing', 'resolved', 'dismissed')),
    CONSTRAINT feedback_items_note_bounded
        CHECK (reviewer_note IS NULL OR length(reviewer_note) <= 500),
    CONSTRAINT feedback_items_review_state_valid CHECK (
        (status IN ('pending', 'reviewing') AND reviewed_at IS NULL)
        OR (status IN ('resolved', 'dismissed') AND reviewed_at IS NOT NULL)
    )
);

CREATE INDEX feedback_items_queue
    ON feedback_items (status, created_at ASC, id ASC);
