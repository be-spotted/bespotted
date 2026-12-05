import type { ImagePickerAsset } from "expo-image-picker";

import type { FeedLevel } from "../features/map/feed/sheetStops";

export type Spot = {
  id: string;
  latitude: number;
  longitude: number;
  caption: string;
  topics: string;
  isMeetup: boolean;
  meetupAt?: string | null;
  /** When the event starts (ISO). Older events have only the text in meetupAt. */
  meetupStartsAt?: string | null;
  mediaKind?: SpotMediaKind | null;
  mediaUrl?: string | null;
  mediaMime?: string | null;
  imageUrl?: string | null;
  /** Server-made copies of imageUrl (backend media_variants.rs); a copy not made yet serves the original. */
  imageSmallUrl?: string | null;
  imageThumbUrl?: string | null;
  imageMediumUrl?: string | null;
  /** The map pin's picture as a square pin copy; a copy not made yet answers 404. */
  pinPictureUrl?: string | null;
  /** Pixels of the stored picture (a video's poster); absent until measured. */
  imageWidth?: number | null;
  imageHeight?: number | null;
  isAnonymous?: boolean;
  authorId: string;
  authorHandle?: string;
  authorName: string;
  authorAvatar?: string | null;
  authorAvatarSmallUrl?: string | null;
  createdAt: string;
  expiresAt?: string | null;
  visibility?: SpotVisibility;
  mine?: boolean;
  likesCount?: number;
  savesCount?: number;
  repliesCount?: number;
  liked?: boolean;
  saved?: boolean;
  authorShadowed?: boolean;
  mentions?: ContentMention[];
  /**
   * Every picture of the post in order, the first one equal to imageUrl. Sent
   * by a backend that takes several pictures; empty for a video or text post.
   */
  pictures?: SpotPicture[];
};

/** One picture of a post with its server-made copies, signed like imageUrl. */
export type SpotPicture = {
  url: string;
  smallUrl: string;
  thumbUrl: string;
  mediumUrl: string;
  width?: number | null;
  height?: number | null;
};

export type ContentMention = { handle: string; userId: string };

export type SpotMediaKind = "image" | "video";
export type SpotVisibility = "public" | "followers";

export type Reply = {
  id: string;
  spotId: string;
  parentReplyId?: string | null;
  authorId: string;
  authorName: string;
  authorAvatar?: string | null;
  authorAvatarSmallUrl?: string | null;
  body: string;
  createdAt: string;
  editedAt?: string | null;
  likesCount?: number;
  liked?: boolean;
  authorShadowed?: boolean;
  mentions?: ContentMention[];
};
export type MapProviderId =
  | "bespotted-liberty"
  | "bespotted-dark"
  | "openfreemap-liberty"
  | "openfreemap-dark"
  | "carto-voyager"
  | "carto-dark";
export type UserProfile = {
  id: string;
  handle?: string;
  displayName: string;
  status: string;
  bio: string;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  avatarSmallUrl?: string | null;
  avatarThumbUrl?: string | null;
  coverMediumUrl?: string | null;
  mine: boolean;
  spotsCount: number;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
  // Absent in profiles cached before friends existed.
  followsYou?: boolean;
  isBlocked: boolean;
  // Absent in profiles cached before the private friends list existed.
  friendsListVisible?: PeopleListAccess;
  friendsListPublic?: boolean;
  // Made on this device from the posts while the server's copy loads: its
  // cover, bio and counts are not known yet.
  partial?: boolean;
};
/** What the viewer sees of a profile's Friends and Following lists. */
export type PeopleListAccess = "all" | "mutual" | "none";
export type UserSummary = UserProfile;
export type SpotWithMetrics = Spot & {
  topicList: string[];
  distanceKm: number;
  searchableTokens: string[];
  searchableNormalized: string;
  captionNormalized: string;
  topicNormalized: string;
  authorNormalized: string;
  meetupAliasNormalized: string;
  meetupAliasTokens: string[];
  topicTokens: string[];
  authorTokens: string[];
  captionTokens: string[];
  createdAtMs: number;
};
export type HubKind = "nearby" | "topic" | "meetups";
export type HubSummary = {
  id: string;
  kind: HubKind;
  title: string;
  subtitle: string;
  topic?: string | null;
  icon: string;
  postsCount: number;
  activePeopleCount: number;
  repliesCount: number;
  likesCount: number;
  distanceKm?: number | null;
  radiusKm?: number;
  score?: number;
};
export type FeedHub = HubSummary & {
  kind: HubKind;
};
export type ProfileTab = "spots" | "friends" | "following";
export type ReplyThreadItem = Reply & { depth: number };
export type PlaceSearchSuggestion = {
  kind: "place";
  id: string;
  title: string;
  subtitle: string;
  coordinate: [number, number];
  resultType: string;
  /** The OpenStreetMap class of the object (highway, place, railway...). */
  osmKey?: string;
};
export type SpotSearchSuggestion = {
  kind: "spot";
  id: string;
  title: string;
  subtitle: string;
  coordinate: [number, number];
  score: number;
  spot: SpotWithMetrics;
};
export type ProfileSearchSuggestion = {
  kind: "profile";
  id: string;
  title: string;
  subtitle: string;
  avatarUrl?: string | null;
};
export type HubSearchSuggestion = {
  kind: "hub";
  id: string;
  title: string;
  subtitle: string;
  coordinate: [number, number];
  // The posts the hub holds on the map right now: empty for a place built
  // elsewhere or not at the current zoom.
  spots: SpotWithMetrics[];
};
export type TopicSearchSuggestion = {
  kind: "topic";
  id: string;
  title: string;
  subtitle: string;
  topic: string;
};
export type SearchSuggestion =
  | PlaceSearchSuggestion
  | SpotSearchSuggestion
  | ProfileSearchSuggestion
  | HubSearchSuggestion
  | TopicSearchSuggestion;
export type ModerationNoticeInfo = {
  targetType?: string | null;
  spotId?: string | null;
  preview?: string | null;
  reference?: string | null;
  validUntil?: string | null;
  canRetry?: boolean | null;
  samePost?: boolean | null;
  rule?: string | null;
  legalBasis?: string | null;
  automatedDetection?: boolean | null;
  outcome?: string | null;
  facts?: string | null;
};
// The account's own active ban with its statement of reasons (DSA Art. 17).
export type AccountRestriction = {
  reference: string;
  kind: string;
  restrictedAt: string;
  rule?: string | null;
  legalBasis?: string | null;
  facts?: string | null;
  automatedDetection?: boolean | null;
};
export type NotificationItem = {
  id: string;
  kind: string;
  actorId: string;
  actorName: string;
  actorAvatar?: string | null;
  actorAvatarSmallUrl?: string | null;
  spotId?: string | null;
  createdAt: string;
  readAt?: string | null;
  spot: Spot | null;
  replyPreview?: string | null;
  moderation?: ModerationNoticeInfo | null;
};
export type PhotonProperties = {
  name?: string;
  street?: string;
  housenumber?: string;
  postcode?: string;
  district?: string;
  city?: string;
  county?: string;
  state?: string;
  country?: string;
  countrycode?: string;
  locality?: string;
  osm_key?: string;
  osm_value?: string;
  osm_type?: string;
  osm_id?: string | number;
  type?: string;
};
export type PhotonFeature = {
  properties?: PhotonProperties;
  geometry?: {
    type?: string;
    coordinates?: number[];
  };
};
export type PhotonResponse = { features?: PhotonFeature[] };
export type PickedImageAsset = Pick<
  ImagePickerAsset,
  "fileName" | "mimeType" | "uri"
>;
export type PickedMediaAsset = Pick<
  ImagePickerAsset,
  "duration" | "fileName" | "fileSize" | "mimeType" | "type" | "uri"
>;

export type FeedSheetLevel = FeedLevel;
export type AppLanguage = "pl" | "en";
export type AppThemeMode = "system" | "light" | "dark" | "oled";
