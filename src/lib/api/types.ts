import type { SpotPicture, SpotVisibility } from "../../app/types";

export type ApiCallOptions = { signal?: AbortSignal };
export type AudienceOptions = ApiCallOptions & { guest?: boolean };

export type HubListParams = {
  lat?: number;
  lng?: number;
  radiusKm?: number;
  limit?: number;
};

export type SpotListParams = HubListParams & {
  followingOnly?: boolean;
  hideOfficial?: boolean;
  savedOnly?: boolean;
  topic?: string;
  meetupOnly?: boolean;
  cursorBefore?: string;
  cursorDistance?: number;
  cursorId?: string;
  sort?: string;
  minDistanceKm?: number;
};

export type SpotPointsParams = {
  west: number;
  south: number;
  east: number;
  north: number;
  followingOnly?: boolean;
  hideOfficial?: boolean;
  topic?: string;
  meetupOnly?: boolean;
};

/** What the map draws of a post it has not loaded: no text, no author. */
export type SpotPoint = {
  id: string;
  latitude: number;
  longitude: number;
  isMeetup?: boolean;
  meetupAt?: string | null;
  createdAt: string;
  expiresAt: string;
  isAnonymous?: boolean;
  initial?: string;
  picture?: string;
  pinPicture?: string;
  repliesCount?: number;
  likesCount?: number;
};

export type SpotPointsPage = { points: SpotPoint[]; truncated: boolean };

export type SpotCitiesParams = Omit<SpotPointsParams, "west" | "south" | "east" | "north">;

/** The newest post of a city the viewer may see; never its author. */
export type CityTeaser = { id: string; excerpt: string; createdAt: string; isAnonymous: boolean };

export type SpotCity = {
  name: string;
  latitude: number;
  longitude: number;
  count: number;
  eventsToday: number;
  /** Events starting today or in the six days after. */
  eventsWeek: number;
  newest: CityTeaser | null;
};

/** Live posts per city; a post counts toward the nearest city within reachKm. */
export type SpotCitiesPage = { reachKm: number; cities: SpotCity[] };

/** A post waiting for its publish time. Only its author ever sees it. */
export type ScheduledSpot = {
  id: string;
  latitude: number;
  longitude: number;
  caption: string;
  topics: string;
  isMeetup: boolean;
  meetupAt?: string | null;
  meetupStartsAt?: string | null;
  imageUrl?: string | null;
  imageSmallUrl?: string | null;
  mediaKind?: string | null;
  mediaUrl?: string | null;
  mediaMime?: string | null;
  isAnonymous: boolean;
  visibility: SpotVisibility;
  ttlHours: number;
  publishAt: string;
  createdAt: string;
  /** Anonymous, waiting for the moderation check; absent on older servers. */
  awaitingCheck?: boolean;
  pictures?: SpotPicture[];
};

export type ReplyPageCursor = { createdAt: string; id: string };

export type SpotViewsInput = {
  impressions?: string[];
  opens?: string[];
};

export type SpotUpdateInput = {
  caption: string;
  topics: string;
  isMeetup: boolean;
  meetupAt: string | null;
  /** Left out by apps that only send text: the server keeps the stored start. */
  meetupStartsAt?: string | null;
  ttlHours?: number;
  visibility: SpotVisibility;
};

export type NewReplyInput = {
  body: string;
  authorName: string;
  parentReplyId: string | null;
};

export type LikeResult = { liked: boolean; likesCount: number };
export type SaveResult = { saved: boolean; savesCount: number };

export type PrivacySettings = { publicFriendsList: boolean };

export type ProfileUpdateInput = {
  handle?: string;
  displayName?: string;
  status?: string;
  bio?: string;
};

export type ProfileCreateInput = {
  displayName?: string;
  handle?: string;
  useSignInAvatar?: boolean;
};

export type CreatedProfile = { handle: string; created: boolean; avatarUrl?: string | null };

export type HandleSuggestion = { handle: string | null };

export type ProfileMediaKind = "avatar" | "cover";

export type ProfileSearchResult = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl?: string | null;
  avatarSmallUrl?: string | null;
  mine: boolean;
};

// Ordered by the newest post the viewer can see; `unseen` when that post is
// newer than the viewer's last visit to the profile.
export type FollowedPerson = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl?: string | null;
  avatarSmallUrl?: string | null;
  unseen: boolean;
};

export type AccountExport = Record<string, unknown>;

export type AccountDeletionResult = {
  deleted?: boolean;
  dataDeleted?: boolean;
  identityDeletionPending?: boolean;
  identityDeletionRequiredOnDevice?: boolean;
  deletedAt?: string;
};

export type LegalVersion = {
  legalVersion: string;
  privacyVersion: string;
  minimumAge: number;
  updatedAt?: string;
};

export type LegalAcceptanceInput = {
  legalVersion?: string;
  privacyVersion?: string;
  ageConfirmed: boolean;
  minimumAge?: number;
  locale?: string;
  analyticsConsent?: boolean;
};

export type LegalAcceptance = {
  acceptedAt: string;
  legalVersion: string;
  privacyVersion: string;
  minimumAge: number;
  ageConfirmed: boolean;
  analyticsConsent?: boolean | null;
};

export type LegalAcceptanceStatus = {
  accepted: boolean;
  acceptedAt: string | null;
  legalVersion?: string;
  privacyVersion?: string;
  minimumAge?: number;
  ageConfirmed?: boolean;
  analyticsConsent: boolean | null;
};

export type AnalyticsConsentResult = {
  saved: boolean;
  analyticsConsent: boolean | null;
};

export type ReportTargetType = "spot" | "reply" | "user" | "message";
export type ReportInput = {
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details?: string;
  illegal?: true;
  goodFaith?: boolean;
};
export type ReportResult = { id: string; duplicate: boolean };

export type FeedbackInput = {
  category: string;
  message: string;
  appVersion?: string;
};
export type FeedbackResult = { id: string };

export type AdminStatus = { isAdmin?: boolean; canBanAccounts?: boolean };

/** The hide that keeps admin-read content out of view; a reply hidden with its post names the post. */
export type AdminContentHidden = {
  actionId: string;
  targetType: "spot" | "reply";
  targetId: string;
  hiddenAt: string;
  rule?: string | null;
  legalBasis?: string | null;
  reviewerNote: string;
  reportId?: string | null;
  reportReason?: string | null;
  caseId?: string | null;
  caseSource?: string | null;
  authorNotified: boolean;
};

/** `GET /api/admin/spots/{id}`. An anonymous post has no handle or name, only the account id. */
export type AdminSpot = {
  id: string;
  content: string;
  mediaUrl?: string | null;
  /** The photo or a video's poster, its 320 px copy and its stored size. */
  imageUrl?: string | null;
  imageThumbUrl?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  /** Every picture of the post in order; sent by a backend that takes several. */
  pictures?: SpotPicture[];
  visibility: string;
  isAnonymous: boolean;
  authorId: string;
  authorHandle?: string | null;
  authorName?: string | null;
  authorRestricted: boolean;
  authorShadowed: boolean;
  createdAt: string;
  expiresAt: string;
  latitude: number;
  longitude: number;
  isMeetup: boolean;
  meetupAt?: string | null;
  replyCount: number;
  likeCount: number;
  impressionCount?: number;
  openCount?: number;
  hidden?: AdminContentHidden | null;
};

/** `GET /api/admin/spots`. `active` ranks by replies (hidden ones too) plus likes. There is no `q` yet: the server refuses it. */
export type AdminSpotListQuery = {
  sort?: "recent" | "active";
  cursor?: string | null;
  limit?: number;
  state?: "all" | "visible" | "hidden";
};
export type AdminSpotPage = { items: AdminSpot[]; nextCursor: string | null };

/** `GET /api/admin/replies/{id}`, with the post it answers. */
export type AdminReply = {
  id: string;
  content: string;
  authorId: string;
  authorHandle?: string | null;
  authorName?: string | null;
  authorRestricted: boolean;
  authorShadowed: boolean;
  createdAt: string;
  editedAt?: string | null;
  parentReplyId?: string | null;
  hidden?: AdminContentHidden | null;
  spot: AdminSpot;
};

/** Daily sums for the operator (`GET /api/admin/stats`), without the team. */
export type OperatorDayStats = {
  day: string;
  newAccounts: number;
  activeAccounts: number;
  posts: number;
  replies: number;
  postsAnsweredInDay: number;
};
export type OperatorStats = {
  accounts: number;
  activeLast7Days: number;
  days: OperatorDayStats[];
};
