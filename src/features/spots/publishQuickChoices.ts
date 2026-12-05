import { addLocalDays, startOfLocalDay, withLocalDay, withLocalTime } from "../../lib/dateTimeMath";
import { MIN_SCHEDULE_AHEAD_MS } from "./schedule";

/**
 * The quick publish times: tonight at 18:00 while that is still ahead,
 * tomorrow at 9:00, and a week from today at the hour already picked.
 */
export function publishQuickChoices(now: number, picked: number) {
  const today = startOfLocalDay(now);
  const tonight = withLocalTime(now, 18, 0);
  return {
    tonight: tonight - now >= MIN_SCHEDULE_AHEAD_MS ? tonight : null,
    tomorrowMorning: withLocalTime(addLocalDays(today, 1).getTime(), 9, 0),
    nextWeek: withLocalDay(Number.isFinite(picked) ? picked : now, addLocalDays(today, 7)),
  };
}
