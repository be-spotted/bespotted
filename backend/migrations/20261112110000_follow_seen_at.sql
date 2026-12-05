-- When the follower last opened this profile. A post newer than this, or than
-- the follow itself while it is NULL, marks the person in the web rail.
ALTER TABLE follows ADD COLUMN IF NOT EXISTS seen_at TIMESTAMPTZ;

-- Earlier visits were never recorded, so existing follows start as seen.
UPDATE follows SET seen_at = NOW() WHERE seen_at IS NULL;
