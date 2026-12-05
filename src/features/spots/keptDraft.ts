import type { SpotVisibility } from "../../app/types";
import type { SpotDraft } from "./useSpotDraft";

// What of a new post outlives its screen being dropped (a phone low on memory
// ends the tab or the app while the camera is open). Pictures cannot be kept:
// their files go with it.
export type KeptDraft = Pick<
  SpotDraft,
  | "coordinate"
  | "caption"
  | "topics"
  | "isMeetup"
  | "isAnonymous"
  | "meetupAt"
  | "meetupStartsAt"
  | "ttlHours"
  | "visibility"
  | "publishAt"
>;

export const keptDraftOf = (draft: SpotDraft): KeptDraft => ({
  coordinate: draft.coordinate,
  caption: draft.caption,
  topics: draft.topics,
  isMeetup: draft.isMeetup,
  isAnonymous: draft.isAnonymous,
  meetupAt: draft.meetupAt,
  meetupStartsAt: draft.meetupStartsAt,
  ttlHours: draft.ttlHours,
  visibility: draft.visibility,
  publishAt: draft.publishAt,
});

const isCoordinate = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);

// Storage is read back as it was found: anything that is not a draft is none.
export const parseKeptDraft = (value: unknown): KeptDraft | null => {
  if (!value || typeof value !== "object") return null;
  const kept = value as Partial<Record<keyof KeptDraft, unknown>>;
  if (!isCoordinate(kept.coordinate) || typeof kept.caption !== "string") return null;
  const text = (field: unknown) => (typeof field === "string" ? field : "");
  const time = (field: unknown) => (typeof field === "string" ? field : null);
  return {
    coordinate: kept.coordinate,
    caption: kept.caption,
    topics: text(kept.topics),
    isMeetup: kept.isMeetup === true,
    isAnonymous: kept.isAnonymous === true,
    meetupAt: text(kept.meetupAt),
    meetupStartsAt: time(kept.meetupStartsAt),
    ttlHours: Number.isFinite(kept.ttlHours) ? Number(kept.ttlHours) : 0,
    visibility: (typeof kept.visibility === "string" ? kept.visibility : "public") as SpotVisibility,
    publishAt: time(kept.publishAt),
  };
};

export type KeptDraftSetters = {
  startPlacingAt: (place: [number, number] | null) => void;
  setCaption: (caption: string) => void;
  setTopics: (topics: string) => void;
  setIsMeetup: (isMeetup: boolean) => void;
  setIsAnonymous: (isAnonymous: boolean) => void;
  setMeetupAt: (meetupAt: string) => void;
  setMeetupStartsAt: (startsAt: string | null) => void;
  setSpotTtlHours: (hours: number) => void;
  setSpotVisibility: (visibility: SpotVisibility) => void;
  setPublishAt: (publishAt: string | null) => void;
};

// Opens the composer at the kept place with the kept text and options. The
// fresh draft is the baseline, so the restored one counts as changed and
// discarding it still asks.
export const restoreKeptDraft = (s: KeptDraftSetters, draft: KeptDraft) => {
  s.startPlacingAt(draft.coordinate);
  s.setCaption(draft.caption);
  s.setTopics(draft.topics);
  s.setIsMeetup(draft.isMeetup);
  s.setIsAnonymous(draft.isAnonymous);
  s.setMeetupAt(draft.meetupAt);
  s.setMeetupStartsAt(draft.meetupStartsAt);
  if (draft.ttlHours > 0) s.setSpotTtlHours(draft.ttlHours);
  s.setSpotVisibility(draft.visibility);
  s.setPublishAt(draft.publishAt);
};
