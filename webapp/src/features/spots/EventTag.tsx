import { mdiCalendarAccountOutline } from "@mdi/js";

import type { Spot } from "@shared/app/types";
import { eventNoteOf, isPastEvent } from "@shared/features/spots/eventTime";
import { useMinuteClock } from "@shared/lib/useMinuteClock";

import { MdiIcon } from "../../ui/MdiIcon";

type TaggedSpot = Pick<Spot, "isMeetup" | "meetupAt" | "meetupStartsAt" | "expiresAt">;

// A meetup's one status line ("Spotkanie · dziś 18:00"): amber text on a
// feed row, the open post and the phone card. An event whose time is only the
// author's text keeps a bare tag with that text beside it, muted and outside
// the tag ("Spotkanie · każdy piątek o 19:00"). Once the event is over the
// label says when it was ("było 13 lis") in muted text. It follows the clock,
// so "jutro" turns into "dziś" at midnight without a reload.
export function EventTag({
  spot,
  format,
}: {
  spot: TaggedSpot;
  format: (spot: TaggedSpot, now: number) => string;
}) {
  const now = useMinuteClock();
  const note = eventNoteOf(spot);
  return (
    <span className="event-status">
      <span className={`event-tag${isPastEvent(spot, now) ? " past" : ""}`}>
        <MdiIcon path={mdiCalendarAccountOutline} size={14} />
        {format(spot, now)}
      </span>
      {note ? <span className="event-note">{`· ${note}`}</span> : null}
    </span>
  );
}
