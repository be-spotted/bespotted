DELETE FROM likes
USING spots
WHERE likes.spot_id = spots.id
  AND likes.user_id = spots.author_id;
