-- Width and height of a post's picture (the photo, or a video's poster), in
-- pixels as stored. NULL until the upload or the size backfill measured it.
-- Additive only: an older backend ignores the columns.
ALTER TABLE spots ADD COLUMN IF NOT EXISTS image_width INTEGER;
ALTER TABLE spots ADD COLUMN IF NOT EXISTS image_height INTEGER;
ALTER TABLE scheduled_spots ADD COLUMN IF NOT EXISTS image_width INTEGER;
ALTER TABLE scheduled_spots ADD COLUMN IF NOT EXISTS image_height INTEGER;
