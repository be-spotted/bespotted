SET synchronous_commit = off;

INSERT INTO user_profiles (user_id, display_name, bio, avatar_url, updated_at)
SELECT 'user-' || lpad(gs::text, 6, '0'), 'Sąsiad ' || gs,
       'Profil testu pojemności bez danych użytkowników.',
       CASE WHEN gs % 3 = 0 THEN '/uploads/capacity/images/seed-' ||
         lpad((((gs - 1) % __IMAGES__) + 1)::text, 3, '0') || '.jpg' END, NOW()
FROM generate_series(1, __USERS__) gs;

WITH cities(city_id, city_name, latitude, longitude) AS (VALUES
  (1, 'Warszawa', 52.2297, 21.0122), (2, 'Kraków', 50.0647, 19.9450),
  (3, 'Łódź', 51.7592, 19.4560), (4, 'Wrocław', 51.1079, 17.0385),
  (5, 'Poznań', 52.4064, 16.9252), (6, 'Gdańsk', 54.3520, 18.6466),
  (7, 'Szczecin', 53.4285, 14.5528), (8, 'Bydgoszcz', 53.1235, 18.0084),
  (9, 'Lublin', 51.2465, 22.5684), (10, 'Białystok', 53.1325, 23.1688),
  (11, 'Katowice', 50.2649, 19.0238), (12, 'Gdynia', 54.5189, 18.5305),
  (13, 'Częstochowa', 50.8118, 19.1203), (14, 'Rzeszów', 50.0412, 21.9991),
  (15, 'Toruń', 53.0138, 18.5984), (16, 'Olsztyn', 53.7784, 20.4801)
), generated AS (
  SELECT gs, city_name,
    latitude + (((gs * 37) % 201) - 100) * 0.001 AS latitude,
    longitude + (((gs * 53) % 201) - 100) * 0.0015 AS longitude
  FROM generate_series(1, __SPOTS__) gs
  JOIN cities ON city_id = ((gs - 1) % 16) + 1
)
INSERT INTO spots (id, latitude, longitude, caption, topics, is_meetup, meetup_at,
  image_url, media_kind, media_url, media_mime, author_id, author_name, author_avatar,
  created_at, expires_at, visibility)
SELECT 'spot-' || lpad(gs::text, 7, '0'),
  latitude, longitude,
  'Syntetyczny wpis testowy numer ' || gs || ' w okolicy ' || city_name || '.',
  CASE gs % 5 WHEN 0 THEN 'pomoc' WHEN 1 THEN 'sport' WHEN 2 THEN 'kawa' WHEN 3 THEN 'park' ELSE 'sąsiedzi' END,
  gs % 20 = 0, CASE WHEN gs % 20 = 0 THEN (NOW() + INTERVAL '2 hours')::text END,
  CASE WHEN gs % 4 <> 0 THEN '/uploads/capacity/images/seed-' ||
    lpad((((gs - 1) % __IMAGES__) + 1)::text, 3, '0') || '.jpg' END,
  CASE WHEN gs % 4 <> 0 THEN 'image' END,
  CASE WHEN gs % 4 <> 0 THEN '/uploads/capacity/images/seed-' ||
    lpad((((gs - 1) % __IMAGES__) + 1)::text, 3, '0') || '.jpg' END,
  CASE WHEN gs % 4 <> 0 THEN 'image/jpeg' END,
  'user-' || lpad((((gs - 1) % __USERS__) + 1)::text, 6, '0'),
  'Sąsiad ' || (((gs - 1) % __USERS__) + 1), NULL,
  NOW() - ((gs % 259200)::text || ' seconds')::interval,
  NOW() + INTERVAL '24 hours', CASE WHEN gs % 10 = 0 THEN 'followers' ELSE 'public' END
FROM generated;

INSERT INTO spot_topics (spot_id, topic)
SELECT 'spot-' || lpad(gs::text, 7, '0'),
  CASE gs % 5 WHEN 0 THEN 'pomoc' WHEN 1 THEN 'sport' WHEN 2 THEN 'kawa' WHEN 3 THEN 'park' ELSE 'sąsiedzi' END
FROM generate_series(1, __SPOTS__) gs;

INSERT INTO likes (spot_id, user_id, created_at)
SELECT 'spot-' || lpad((((gs - 1) / 5) + 1)::text, 7, '0'),
  'user-' || lpad((((gs - 1) % __USERS__) + 1)::text, 6, '0'), NOW()
FROM generate_series(1, __LIKES__) gs ON CONFLICT DO NOTHING;

INSERT INTO spot_saves (spot_id, user_id, created_at)
SELECT 'spot-' || lpad((gs * 2)::text, 7, '0'),
  'user-' || lpad(((gs % __USERS__) + 1)::text, 6, '0'), NOW()
FROM generate_series(1, __SAVES__) gs ON CONFLICT DO NOTHING;

INSERT INTO replies (id, spot_id, parent_reply_id, author_id, author_name, body, created_at)
SELECT 'reply-' || lpad(gs::text, 7, '0'), 'spot-' || lpad(gs::text, 7, '0'), NULL,
  'user-' || lpad(((gs % __USERS__) + 1)::text, 6, '0'), 'Sąsiad ' || ((gs % __USERS__) + 1),
  'Realistyczna odpowiedź testowa.', NOW() FROM generate_series(1, __SPOTS__) gs;

INSERT INTO follows (follower_id, following_id, created_at)
SELECT 'user-' || lpad((((gs - 1) / 10) + 1)::text, 6, '0'),
  'user-' || lpad(((((gs - 1) / 10 + (gs - 1) % 10 + 1) % __USERS__) + 1)::text, 6, '0'), NOW()
FROM generate_series(1, __FOLLOWS__) gs ON CONFLICT DO NOTHING;

VACUUM (ANALYZE);
