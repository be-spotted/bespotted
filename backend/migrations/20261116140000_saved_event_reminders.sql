-- One reminder per person and saved event, about an hour before it starts.
-- A row means the reminder was created, so a dismissed notification is never
-- sent again. starts_at is the start time it was sent for. Additive only: an
-- older backend ignores the table and the function.
CREATE TABLE IF NOT EXISTS saved_event_reminders (
    user_id TEXT NOT NULL,
    spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    starts_at TIMESTAMPTZ NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, spot_id)
);

-- When an event starts, by the same rule as eventStartOf in
-- src/features/spots/eventTime.ts: the structured start, else meetup_at when
-- it is exactly an ISO time with a zone (how official posts and older clients
-- stored it), never a guess from free text. A value that matches the shape but
-- is not a real time gives NULL instead of failing the query.
CREATE OR REPLACE FUNCTION bespotted_event_start(
    is_meetup BOOLEAN,
    starts_at TIMESTAMPTZ,
    meetup_text TEXT
) RETURNS TIMESTAMPTZ
LANGUAGE plpgsql STABLE AS $$
DECLARE
    trimmed TEXT := regexp_replace(COALESCE(meetup_text, ''), '^\s+|\s+$', '', 'g');
BEGIN
    IF NOT COALESCE(is_meetup, FALSE) THEN
        RETURN NULL;
    END IF;
    IF starts_at IS NOT NULL THEN
        RETURN starts_at;
    END IF;
    IF trimmed !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$' THEN
        RETURN NULL;
    END IF;
    RETURN trimmed::timestamptz;
EXCEPTION WHEN others THEN
    RETURN NULL;
END;
$$;
