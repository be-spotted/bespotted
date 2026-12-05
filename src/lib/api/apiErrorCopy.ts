import type { AppLanguage } from "../../app/types";
import { RULE_LABELS, type ModerationRule } from "../../features/moderation/moderationRules";
import { CONTACT_EMAIL } from "../configConstants";

// Errors the app makes itself, before the server answers.
export const CLIENT_ERROR_COPY = {
  pl: {
    timeout: "Serwer nie odpowiada. Spróbuj ponownie za chwilę.",
    networkError: "Brak połączenia. Sprawdź internet i spróbuj ponownie.",
    unauthorized: "Brak ważnej sesji",
  },
  en: {
    timeout: "The server is not responding. Try again in a moment.",
    networkError: "No connection. Check your internet and try again.",
    unauthorized: "Your session has expired. Sign in again.",
  },
} as const;

const HELPLINES = {
  pl: "Jeśli jest Ci teraz ciężko, zadzwoń pod bezpłatny numer 800 70 2222 (całą dobę). Do 18 lat: 116 111. W nagłym zagrożeniu: 112.",
  en: "If you are struggling right now, call 800 70 2222 (free, 24/7). Under 18: 116 111. In an emergency: 112.",
};

const REJECTION_COPY = {
  pl: {
    rejected: "Nie możemy opublikować tej treści.",
    rule: (label: string) => `Narusza zasadę Regulaminu „${label}”.`,
    appeal: `Jeśli uważasz, że to pomyłka, napisz na ${CONTACT_EMAIL}.`,
  },
  en: {
    rejected: "We can't publish this.",
    rule: (label: string) => `It breaks the Terms rule "${label}".`,
    appeal: `If you think this is a mistake, email ${CONTACT_EMAIL}.`,
  },
};

// The server sends Polish text, so a Polish interface shows it as it is. These
// are the English versions of the reasons the backend names
// (backend/src/error_reason.rs).
const ENGLISH_REASONS: Record<string, string> = {
  held_for_review:
    "This post is not published yet. A moderator will review it, and you will get a notification if it is approved.",
  crisis_held: `This post is waiting for a moderator. ${HELPLINES.en}`,
  awaiting_check:
    "This post is waiting for a check and is not visible yet. If it passes, we will publish it for you. You do not need to send it again.",
  content_rejected: REJECTION_COPY.en.rejected,
  content_rejected_self_harm: `${REJECTION_COPY.en.rejected} ${HELPLINES.en}`,
  too_many_actions: "Too many actions in a short time. Try again later.",
  server_busy: "The server is busy with other uploads. Try again in a moment.",
  export_in_progress: "Your data export is already being prepared. Try again in a moment.",
  spot_pace: "Slow down a little. Bespotted is for people, not for mass posting.",
  reply_pace: "Slow down with replies a little. Keep the conversation human.",
  spot_daily_limit: "You have reached today's post limit. Come back tomorrow.",
  duplicate_caption: "You already posted this text today. Be more specific or refresh your existing post.",
  duplicate_scheduled: "You already have a scheduled post with this text. Cancel it or change the text.",
  duplicate_reply: "Don't send the same reply several times.",
  link_list: "Write a normal description, not a list of links.",
  spam_like: "This looks like automated spam.",
  repeated_characters: "Remove the repeated characters.",
  text_too_long: "This text is too long to check.",
  caption_length: "The description must have 1 to 280 characters.",
  reply_length: "The reply must have 1 to 280 characters.",
  meetup_length: "Time and place can have at most 200 characters.",
  topics_length: "The topics are too long.",
  reply_depth: "Answer the first reply instead.",
  event_media_required: "Add a photo or video to the event.",
  event_time_required: "Choose the date and time of the event.",
  event_before_publish: "The event must start after the post is published.",
  event_too_far: "The event starts too far ahead of the post.",
  schedule_time_required: "Choose the publication date and time.",
  schedule_too_far: "The post is scheduled too far ahead.",
  name_length: "The profile name must have 1 to 64 characters.",
  name_reserved: "This name is reserved.",
  handle_format:
    "The tag must have 3 to 20 characters, start with a letter and use only a-z, digits or _.",
  handle_taken: "This tag is already taken.",
  handle_reserved: "This tag is reserved.",
  status_length: "The status is too long (at most 80 characters).",
  profile_required: "Finish your profile first.",
  image_too_large: "The photo is too large (at most 10 MB).",
  video_too_large: "The video is too large (at most 25 MB).",
  too_many_pictures: "A post takes at most 4 photos.",
  video_with_pictures: "Add a video on its own, without photos.",
  pictures_too_large: "The photos are too large together (at most 25 MB per post).",
  image_unsupported: "Only JPEG, PNG and WebP photos are supported.",
  video_unsupported: "MP4, MOV and WebM videos up to 30 seconds are supported.",
  image_unreadable: "This photo could not be read. Choose another one.",
  video_unreadable: "This video could not be read. Try again or choose another one.",
  upload_timeout: "The upload took too long.",
  terms_required: "Accept the current Terms, Privacy Policy and the 16+ requirement first.",
  age_required: "Bespotted is for people aged 16 and over.",
  account_restricted:
    `Your account is restricted. You can still read, report, export and delete your data. If this is a mistake, email ${CONTACT_EMAIL}.`,
  spot_not_found: "This post was not found.",
  reply_not_found: "This reply was not found.",
  user_not_found: "This user was not found.",
  report_details_length: "The report text is too long.",
  report_good_faith: "Confirm that you are reporting in good faith.",
  feedback_length: "The message must have 3 to 2000 characters.",
  web_push_disabled: "Browser notifications are turned off.",
};

const ENGLISH_CODES: Record<string, string> = {
  timeout: CLIENT_ERROR_COPY.en.timeout,
  network_error: CLIENT_ERROR_COPY.en.networkError,
  unauthorized: CLIENT_ERROR_COPY.en.unauthorized,
  rate_limited: ENGLISH_REASONS.too_many_actions,
  moderation_unavailable: "We can't check the content right now. Try again in a moment.",
  feature_disabled: "This is paused for a moment. Try again later.",
  internal_error: "Server error. Try again in a moment.",
};

export type ApiErrorParts = {
  code: string | null;
  reason: string | null;
  rule: ModerationRule | null;
};

// An automatic rejection names the broken Terms rule and how to object (DSA
// Art. 17). The self-harm one keeps the helplines.
function rejectionText(error: ApiErrorParts, language: AppLanguage) {
  if (!error.rule) return null;
  if (error.reason !== "content_rejected" && error.reason !== "content_rejected_self_harm") {
    return null;
  }
  const copy = REJECTION_COPY[language];
  const parts = [copy.rejected, copy.rule(RULE_LABELS[language][error.rule])];
  if (error.reason === "content_rejected_self_harm") parts.push(HELPLINES[language]);
  parts.push(copy.appeal);
  return parts.join(" ");
}

// The text for an API error in the interface language, or null where the
// server's own text (Polish) or the caller's fallback should be used.
export function apiErrorText(error: ApiErrorParts, language: AppLanguage): string | null {
  const rejection = rejectionText(error, language);
  if (rejection) return rejection;
  if (language === "pl") return null;
  return (
    (error.reason ? ENGLISH_REASONS[error.reason] : undefined) ??
    (error.code ? ENGLISH_CODES[error.code] : undefined) ??
    null
  );
}
