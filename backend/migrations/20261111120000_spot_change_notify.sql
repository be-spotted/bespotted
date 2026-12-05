-- Live map: every change to what a post shows is reported on the spot_changes
-- channel. The place is rounded to about a kilometre and the post is not
-- named, so a listener learns only that something near there changed. Equal
-- payloads in one transaction are sent once by PostgreSQL.
--
-- Author-wide writes must stay silent, or one event would link all of an
-- author's places: the avatar snapshot is left out of the UPDATE columns, and
-- account deletion sets bespotted.live_quiet for its transaction.
CREATE OR REPLACE FUNCTION bespotted_notify_spot_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF current_setting('bespotted.live_quiet', TRUE) = 'on' THEN
        RETURN NULL;
    END IF;
    IF TG_OP <> 'INSERT' THEN
        PERFORM pg_notify('spot_changes', json_build_object(
            'lat', round(OLD.latitude::numeric, 2),
            'lng', round(OLD.longitude::numeric, 2))::text);
    END IF;
    IF TG_OP <> 'DELETE' THEN
        PERFORM pg_notify('spot_changes', json_build_object(
            'lat', round(NEW.latitude::numeric, 2),
            'lng', round(NEW.longitude::numeric, 2))::text);
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS spots_notify_change ON spots;
DROP TRIGGER IF EXISTS spots_notify_insert_delete ON spots;
DROP TRIGGER IF EXISTS spots_notify_update ON spots;
CREATE TRIGGER spots_notify_insert_delete
    AFTER INSERT OR DELETE ON spots
    FOR EACH ROW EXECUTE FUNCTION bespotted_notify_spot_change();
CREATE TRIGGER spots_notify_update
    AFTER UPDATE OF latitude, longitude, caption, topics, is_meetup, meetup_at,
        image_url, media_kind, media_url, expires_at, visibility,
        moderation_hidden_at
    ON spots
    FOR EACH ROW EXECUTE FUNCTION bespotted_notify_spot_change();
