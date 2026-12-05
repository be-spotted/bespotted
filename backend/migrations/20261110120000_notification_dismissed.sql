-- A dismissed operator alert stays as a row, hidden from the list, because the
-- catch-up worker compares new queue items with the newest alert. Removed
-- after 30 days like every other read operator alert.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dismissed_at TIMESTAMPTZ;
