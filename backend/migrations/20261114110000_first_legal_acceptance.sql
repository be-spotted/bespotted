-- When an account first accepted the rules, which is when its sign-up
-- finished. `accepted_at` moves with every new legal version, so it cannot
-- count sign-ups. Older rows take their latest acceptance as the best known
-- value. Operator statistics read only daily sums of it.
ALTER TABLE legal_acceptances ADD COLUMN IF NOT EXISTS first_accepted_at TIMESTAMPTZ;

-- The backfill also touches restricted and deleting accounts, whose writes the
-- restriction trigger would otherwise reject and stop the migration.
SELECT set_config('bespotted.restriction_bypass', 'on', TRUE);
UPDATE legal_acceptances SET first_accepted_at = accepted_at WHERE first_accepted_at IS NULL;
SELECT set_config('bespotted.restriction_bypass', 'off', TRUE);

ALTER TABLE legal_acceptances ALTER COLUMN first_accepted_at SET DEFAULT NOW();
