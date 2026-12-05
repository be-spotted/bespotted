-- Live map: only public posts are reported. A followers-only post is not on any
-- list a guest or a stranger can load, so its time and rough place must not
-- reach the public stream either. A post that stops or starts being public is
-- still reported once, at the place where it was or is public.
CREATE OR REPLACE FUNCTION bespotted_notify_spot_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF current_setting('bespotted.live_quiet', TRUE) = 'on' THEN
        RETURN NULL;
    END IF;
    IF TG_OP <> 'INSERT' AND OLD.visibility = 'public' THEN
        PERFORM pg_notify('spot_changes', json_build_object(
            'lat', round(OLD.latitude::numeric, 2),
            'lng', round(OLD.longitude::numeric, 2))::text);
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.visibility = 'public' THEN
        PERFORM pg_notify('spot_changes', json_build_object(
            'lat', round(NEW.latitude::numeric, 2),
            'lng', round(NEW.longitude::numeric, 2))::text);
    END IF;
    RETURN NULL;
END;
$$;
