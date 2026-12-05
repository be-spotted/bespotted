import type { AppLanguage, Spot } from "../../app/types";
import { countLabel } from "../../i18n/plural";
import { compareIds } from "../../lib/compareIds";
import { formatDate, localeFor } from "../../lib/dateFormat";
import { eventStartOf, isEventRunning } from "../spots/eventTime";

// The look of a map marker, from docs/UI_GUIDELINES.md "Map language". The web
// app draws it on a canvas, the mobile app builds it from native layers, and
// both read these numbers so they stay the same drawing.
export const SPOT_PIN = {
  WIDTH: 64,
  HEIGHT: 81,
  TIP: 73,
  MIDDLE: 40,
  DISK: 25,
  RING: 23,
  RING_WIDTH: 3,
  FACE: 18.5,
  BADGE_X: 21,
  BADGE_Y: -21,
  BADGE: 8,
  BADGE_EDGE: 9.5,
} as const;

// A hub is a square on the same canvas: square means a place, round means one post.
export const HUB_PIN = { SIZE: 46, GAP: 8, RADIUS: 11, EDGE: 2 } as const;

export const SPOT_PIN_COLORS = {
  post: "#B39FEF",
  meetup: "#F2B866",
  disk: "#111114",
  track: "rgba(255, 255, 255, 0.16)",
  person: "#5B2BD0",
  time: "#1D1D1F",
  anonymous: "#2C2C2E",
  anonymousIcon: "#E5E5EA",
  // A face whose picture is still on its way: plain, never a letter that a
  // photo then replaces.
  pending: "#2C2C2E",
  onPerson: "#FFFFFF",
  badge: "#FFFFFF",
  onBadge: "#1D1D1F",
  hub: "#5B2BD0",
  hubEdge: "#FFFFFF",
  onHub: "#FFFFFF",
  shadow: "rgba(0, 0, 0, 0.65)",
} as const;

// Other pins step back while one is open.
export const PIN_BACK_OPACITY = 0.78;
const LIFE_STEP = 5;
const MAX_BADGE = 9;

export type SpotPinFace =
  | { kind: "anonymous" }
  | { kind: "time"; label: string }
  | { kind: "initial"; label: string };

export type SpotPinKind = "post" | "meetup";

export type SpotPinLook = {
  kind: SpotPinKind;
  face: SpotPinFace;
  // Percent of the post's time left, in steps so images can be shared.
  life: number;
  badge: string | null;
};

type PinSpot = Pick<
  Spot,
  | "authorName"
  | "createdAt"
  | "expiresAt"
  | "isAnonymous"
  | "isMeetup"
  | "meetupAt"
  | "meetupStartsAt"
  | "repliesCount"
>;

type EventSpot = Pick<Spot, "isMeetup" | "meetupAt" | "meetupStartsAt">;

// The face of a meetup that has started, in place of its hour.
const RUNNING_LABEL: Record<AppLanguage, string> = { pl: "teraz", en: "now" };

const twoDigits = (value: number) => String(value).padStart(2, "0");

const clockLabel = (time: number) => {
  const date = new Date(time);
  return `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
};

const dayOffset = (date: Date, now: Date) => {
  const start = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  return Math.round((start(date) - start(now)) / 86_400_000);
};

const isToday = (time: number, now: number) => dayOffset(new Date(time), new Date(now)) === 0;

// A meetup on another day shows its date instead of an hour that reads as
// today's, with the month as a word, so "4 Dec" never reads as April. Without
// a language it stays "04.12", and a running meetup keeps its hour.
const meetupFaceLabel = (
  spot: EventSpot & Partial<Pick<Spot, "expiresAt">>,
  now: number,
  language?: AppLanguage,
) => {
  const start = eventStartOf(spot);
  if (start === null) return null;
  if (language && isEventRunning(spot, now)) return RUNNING_LABEL[language];
  if (isToday(start, now)) return clockLabel(start);
  if (language) return formatDate(start, localeFor(language), "date");
  const date = new Date(start);
  return `${twoDigits(date.getDate())}.${twoDigits(date.getMonth() + 1)}`;
};

const initialOf = (name: string) =>
  Array.from(name.trim())[0]?.toUpperCase() ?? "?";

// An anonymous post never shows anything from its author's name.
export const spotPinFace = (spot: PinSpot, now: number, language?: AppLanguage): SpotPinFace => {
  const time = meetupFaceLabel(spot, now, language);
  if (time) return { kind: "time", label: time };
  if (spot.isAnonymous) return { kind: "anonymous" };
  return { kind: "initial", label: initialOf(spot.authorName) };
};

export const spotPinLife = (spot: PinSpot, now: number) => {
  const end = spot.expiresAt ? new Date(spot.expiresAt).getTime() : Number.NaN;
  const start = new Date(spot.createdAt).getTime();
  if (!Number.isFinite(end) || !Number.isFinite(start) || end <= start) return 100;
  const left = Math.max(0, Math.min(1, (end - now) / (end - start)));
  return Math.ceil((left * 100) / LIFE_STEP) * LIFE_STEP;
};

export const spotPinBadge = (replies?: number) => {
  if (!replies || replies < 1) return null;
  return replies > MAX_BADGE ? `${MAX_BADGE}+` : String(replies);
};

export const spotPinLook = (spot: PinSpot, now: number, language?: AppLanguage): SpotPinLook => ({
  kind: spot.isMeetup ? "meetup" : "post",
  face: spotPinFace(spot, now, language),
  life: spotPinLife(spot, now),
  badge: spotPinBadge(spot.repliesCount),
});

// The mobile map shows images from files, so it has fewer ring steps and one
// badge image per label.
export const SPOT_PIN_LIFE_STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const IMAGE_LIFE_STEP = 10;

export const spotPinImageName = (kind: SpotPinKind, face: SpotPinFace["kind"], life: number) =>
  `spot-pin-${kind}-${face}-${Math.ceil(life / IMAGE_LIFE_STEP) * IMAGE_LIFE_STEP}`;

// The app's map draws a pin's picture as a square image under a frame with a
// round hole (map layers cannot crop round). The square's corners must stay on
// the dark disk, so the hole is a little smaller than the letter's face:
// DISK / sqrt(2), rounded down.
export const PIN_PICTURE_RADIUS = 17.5;

export const spotPinFrameName = (kind: SpotPinKind, life: number) =>
  `spot-pin-${kind}-frame-${Math.ceil(life / IMAGE_LIFE_STEP) * IMAGE_LIFE_STEP}`;

export const spotPinBadgeImageName = (label: string) =>
  `spot-badge-${label.replace("+", "plus")}`;

export const spotPinBadgeLabels = (): [string, string][] =>
  Array.from({ length: MAX_BADGE + 1 }, (_, index) =>
    index < MAX_BADGE ? String(index + 1) : `${MAX_BADGE}+`,
  ).map((label) => [spotPinBadgeImageName(label), label]);

// A square shows its real count up to 999, so a city that took in its
// neighbours ("Wrocław +4") never reads "99+" beside a card that says 88.
export const hubCountLabel = (count: number) => (count > 999 ? "999+" : String(count));

export const postCountLabel = (count: number, language: AppLanguage) =>
  language === "pl"
    ? countLabel(count, { one: "wpis", few: "wpisy", many: "wpisów" })
    : `${count} ${count === 1 ? "post" : "posts"}`;

const dayLabel = (date: Date, language: AppLanguage, now: Date) => {
  const offset = dayOffset(date, now);
  if (offset === 0) return language === "pl" ? "dziś" : "today";
  if (offset === 1) return language === "pl" ? "jutro" : "tomorrow";
  return formatDate(date, localeFor(language), "date");
};

// A meetup's time appears once. Today the pin shows the hour, so a post card
// adds nothing; on another day the pin shows the date, so the card adds the
// hour. A hub's square shows neither, so its card carries the day and hour.
export const spotCardWhen = (
  spot: EventSpot,
  language: AppLanguage,
  options: { now: number; onHub: boolean },
) => {
  const start = eventStartOf(spot);
  if (start === null) return null;
  const time = clockLabel(start);
  const date = new Date(start);
  const now = new Date(options.now);
  const today = dayOffset(date, now) === 0;
  if (options.onHub) return today ? time : `${dayLabel(date, language, now)} ${time}`;
  return today ? null : time;
};

const meetupsToday = (spots: EventSpot[], now: number) =>
  spots.filter((spot) => {
    const start = eventStartOf(spot);
    return start !== null && isToday(start, now);
  }).length;

// What a hub's count does not say: how many meetups happen there today.
export const hubMeetupsLine = (
  spots: EventSpot[],
  language: AppLanguage,
  now: number,
) => {
  const meetups = meetupsToday(spots, now);
  if (!meetups) return null;
  return language === "pl"
    ? `${countLabel(meetups, { one: "wydarzenie", few: "wydarzenia", many: "wydarzeń" })} dziś`
    : `${meetups} ${meetups === 1 ? "event" : "events"} today`;
};

export const hubCountLine = (
  spots: EventSpot[],
  language: AppLanguage,
  now: number,
) => {
  const posts = postCountLabel(spots.length, language);
  const meetups = hubMeetupsLine(spots, language, now);
  return meetups ? `${posts} · ${meetups}` : posts;
};

// The order of a hub's card: coming meetups first, soonest first, then the
// other posts, newest first.
export const hubSpotsInOrder = <T extends Pick<Spot, "createdAt" | "id"> & EventSpot>(
  spots: T[],
  now: number,
): T[] => {
  const timeOf = (value?: string | null) => (value ? new Date(value).getTime() : Number.NaN);
  const startOf = (spot: T) => eventStartOf(spot) ?? Number.NaN;
  const coming = (spot: T) => startOf(spot) >= now;
  const upcoming = spots
    .filter(coming)
    .sort((a, b) => startOf(a) - startOf(b) || compareIds(a, b));
  const rest = spots
    .filter((spot) => !coming(spot))
    .sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt) || compareIds(a, b));
  return [...upcoming, ...rest];
};
