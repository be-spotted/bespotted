/**
 * The parts of a card's event tag in the order they stay when the line is
 * short: the date and time, then the weekday, then the label. "Wydarzenie ·
 * czw. 26 lis, 22:00" gives ["26 lis, 22:00", "czw. ", "Wydarzenie · "].
 */
export function eventTagParts(tag: string): string[] {
  const cut = tag.indexOf(" · ");
  if (cut < 0) return [tag];
  const when = tag.slice(cut + 3);
  const weekday = /^(\S+ )(.+, .+)$/.exec(when);
  return [...(weekday ? [weekday[2], weekday[1]] : [when]), tag.slice(0, cut + 3)];
}
