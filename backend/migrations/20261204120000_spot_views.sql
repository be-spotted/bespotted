-- Internal per-post engagement counts: list/card impressions and detail opens.
-- Deduplicated per viewer (account or daily anonymous hash) and Warsaw calendar day.
CREATE TABLE IF NOT EXISTS spot_views (
    spot_id TEXT NOT NULL REFERENCES spots(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('impression', 'open')),
    viewer_key TEXT NOT NULL CHECK (char_length(viewer_key) BETWEEN 3 AND 256),
    view_date DATE NOT NULL DEFAULT ((NOW() AT TIME ZONE 'Europe/Warsaw')::date),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (spot_id, kind, viewer_key, view_date)
);

CREATE INDEX IF NOT EXISTS idx_spot_views_date_kind ON spot_views (view_date, kind);
CREATE INDEX IF NOT EXISTS idx_spot_views_spot_kind ON spot_views (spot_id, kind);
