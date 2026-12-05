-- An anonymous post is public and its stored position is coarse. The raw position
-- is not kept, so a leak of the table cannot place the author either.
SELECT set_config('bespotted.restriction_bypass', 'on', TRUE);

UPDATE spots
SET visibility = 'public',
    latitude = round(latitude::numeric, 3)::double precision,
    longitude = round(longitude::numeric, 3)::double precision,
    submit_fingerprint = NULL
WHERE is_anonymous;

SELECT set_config('bespotted.restriction_bypass', 'off', TRUE);

ALTER TABLE spots ADD CONSTRAINT spots_anonymous_is_public
    CHECK (NOT is_anonymous OR visibility = 'public');
