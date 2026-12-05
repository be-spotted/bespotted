-- A post with several pictures keeps its first picture in the existing image
-- columns, so an older client still shows one. Pictures two and later are
-- this ordered list of {"url", "width", "height"}, each a stored JPEG with the
-- same sized copies as the first. Additive only: an older backend ignores it.
ALTER TABLE spots
    ADD COLUMN IF NOT EXISTS extra_pictures JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE scheduled_spots
    ADD COLUMN IF NOT EXISTS extra_pictures JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE spots DROP CONSTRAINT IF EXISTS spots_extra_pictures_shape;
ALTER TABLE spots ADD CONSTRAINT spots_extra_pictures_shape CHECK (
    jsonb_typeof(extra_pictures) = 'array' AND jsonb_array_length(extra_pictures) <= 5
);
ALTER TABLE scheduled_spots DROP CONSTRAINT IF EXISTS scheduled_spots_extra_pictures_shape;
ALTER TABLE scheduled_spots ADD CONSTRAINT scheduled_spots_extra_pictures_shape CHECK (
    jsonb_typeof(extra_pictures) = 'array' AND jsonb_array_length(extra_pictures) <= 5
);
