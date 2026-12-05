-- Admin edits to the place hubs the web map builds from map tiles. A custom row
-- is a place the admin adds, with its own radius. A rename row gives a new name
-- to an automatic place, and a hidden row stops one from forming a hub: both
-- find their automatic place by its tile name close to the stored point.
CREATE TABLE IF NOT EXISTS place_hub_overrides (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('custom', 'rename', 'hidden')),
    name TEXT CHECK (name IS NULL OR char_length(name) BETWEEN 1 AND 80),
    source_name TEXT CHECK (source_name IS NULL OR char_length(source_name) BETWEEN 1 AND 120),
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    radius_meters INTEGER CHECK (radius_meters IS NULL OR radius_meters BETWEEN 30 AND 1000),
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT place_hub_overrides_kind_fields CHECK (
        CASE kind
            WHEN 'custom'
                THEN name IS NOT NULL AND radius_meters IS NOT NULL AND source_name IS NULL
            WHEN 'rename'
                THEN name IS NOT NULL AND source_name IS NOT NULL AND radius_meters IS NULL
            ELSE name IS NULL AND source_name IS NOT NULL AND radius_meters IS NULL
        END
    )
);
