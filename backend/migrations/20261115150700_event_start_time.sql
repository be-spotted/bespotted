-- When an event starts. NULL for every post that is not an event and for events
-- whose time is only the free text in meetup_at (older apps and older posts).
-- Additive only: an older backend ignores the column.
ALTER TABLE spots ADD COLUMN IF NOT EXISTS meetup_starts_at TIMESTAMPTZ;
ALTER TABLE scheduled_spots ADD COLUMN IF NOT EXISTS meetup_starts_at TIMESTAMPTZ;
