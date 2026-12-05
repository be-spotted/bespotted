-- A "someone you follow posted" notification for an anonymous post points
-- at its author. Stop keeping them; new ones are no longer created.
DELETE FROM notifications n
USING spots s
WHERE n.spot_id = s.id
  AND s.is_anonymous
  AND n.kind = 'followed_spot';
