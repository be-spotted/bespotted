SET synchronous_commit = off;

-- Every token user starts __PER_USER__ accepted conversations with the next users
-- in line, so each of them takes part in twice that many.
INSERT INTO direct_conversations (id, requester_id, recipient_id, accepted_at,
  requester_read_at, recipient_read_at, created_at)
SELECT 'dm-' || lpad(u::text, 6, '0') || '-' || j,
  'user-' || lpad(u::text, 6, '0'),
  'user-' || lpad((((u - 1 + j) % __TOKENS__) + 1)::text, 6, '0'),
  NOW() - INTERVAL '20 days',
  NOW() - ((u + j) % 3) * INTERVAL '2 days',
  NOW() - ((u + j) % 4) * INTERVAL '1 day',
  NOW() - INTERVAL '30 days'
FROM generate_series(1, __TOKENS__) u, generate_series(1, __PER_USER__) j;

-- 20 to 80 messages in a conversation, the two people taking turns.
INSERT INTO direct_messages (id, conversation_id, sender_id, body, created_at)
SELECT c.id || '-' || n, c.id,
  CASE WHEN n % 2 = 0 THEN c.requester_id ELSE c.recipient_id END,
  'Hej, widzimy się jutro przy bibliotece około osiemnastej? Daj znać, czy pasuje. ' || n,
  NOW() - n * INTERVAL '5 hours'
FROM direct_conversations c
CROSS JOIN LATERAL generate_series(1, 20 + 15 * ((hashtext(c.id) & 2147483647) % 5)) n;

VACUUM (ANALYZE) direct_conversations, direct_messages;
