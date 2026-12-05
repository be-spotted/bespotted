ALTER TABLE spots ADD COLUMN IF NOT EXISTS media_kind TEXT;
ALTER TABLE spots ADD COLUMN IF NOT EXISTS media_url TEXT;
ALTER TABLE spots ADD COLUMN IF NOT EXISTS media_mime TEXT;

UPDATE spots
SET
    media_kind = 'image',
    media_url = image_url,
    media_mime = CASE
        WHEN lower(split_part(image_url, '?', 1)) LIKE '%.png' THEN 'image/png'
        WHEN lower(split_part(image_url, '?', 1)) LIKE '%.webp' THEN 'image/webp'
        ELSE 'image/jpeg'
    END
WHERE image_url IS NOT NULL
  AND media_kind IS NULL
  AND media_url IS NULL
  AND media_mime IS NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'spots_media_contract' AND conrelid = 'spots'::regclass
    ) THEN
        ALTER TABLE spots ADD CONSTRAINT spots_media_contract CHECK (
            (
                media_kind IS NULL
                AND media_url IS NULL
                AND media_mime IS NULL
            )
            OR (
                media_kind = 'image'
                AND media_url IS NOT NULL
                AND media_mime IN ('image/jpeg', 'image/png', 'image/webp')
                AND image_url IS NOT NULL
            )
            OR (
                media_kind = 'video'
                AND media_url IS NOT NULL
                AND media_mime = 'video/mp4'
                AND image_url IS NOT NULL
            )
        ) NOT VALID;
    END IF;
END $$;

ALTER TABLE spots VALIDATE CONSTRAINT spots_media_contract;
