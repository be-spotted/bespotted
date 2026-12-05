-- An anonymous post the moderation judge could not read waits in
-- scheduled_spots, unpublished, until the judge or a person decides.
-- hold_state: awaiting_judge (the worker asks the judge), awaiting_person (the
-- judge held it or a person is reviewing it), released (the publisher takes it).
-- held_since is when it was sent. review_case_id is the moderation case an
-- operator decides it in.
ALTER TABLE scheduled_spots ADD COLUMN IF NOT EXISTS hold_state TEXT;
ALTER TABLE scheduled_spots ADD COLUMN IF NOT EXISTS held_since TIMESTAMPTZ;
ALTER TABLE scheduled_spots ADD COLUMN IF NOT EXISTS review_case_id TEXT;

ALTER TABLE scheduled_spots DROP CONSTRAINT IF EXISTS scheduled_spots_hold_valid;
ALTER TABLE scheduled_spots ADD CONSTRAINT scheduled_spots_hold_valid
    CHECK (
        (hold_state IS NULL AND held_since IS NULL AND review_case_id IS NULL)
        OR (hold_state IN ('awaiting_judge', 'awaiting_person', 'released')
            AND held_since IS NOT NULL
            AND (review_case_id IS NULL OR char_length(review_case_id) BETWEEN 1 AND 128))
    );

CREATE INDEX IF NOT EXISTS idx_scheduled_spots_held
    ON scheduled_spots (held_since, id)
    WHERE hold_state IN ('awaiting_judge', 'awaiting_person');
CREATE INDEX IF NOT EXISTS idx_scheduled_spots_review_case
    ON scheduled_spots (review_case_id)
    WHERE review_case_id IS NOT NULL;
