-- Set when the author changes the text of a reply; the apps show "edited".
ALTER TABLE replies ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
