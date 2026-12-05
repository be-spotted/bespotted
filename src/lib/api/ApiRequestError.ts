import type { AppLanguage } from "../../app/types";
import { isModerationRule, type ModerationRule } from "../../features/moderation/moderationRules";
import { apiErrorText } from "./apiErrorCopy";

export type ApiErrorCode =
  | "moderation_blocked"
  | "moderation_unavailable"
  | "feature_disabled"
  | "rate_limited"
  | "validation_error"
  | "unauthorized"
  | "forbidden"
  | "conflict"
  | "not_found"
  | "internal_error"
  | "timeout"
  | "network_error";

export type ApiErrorField =
  | "caption"
  | "topics"
  | "meetupAt"
  | "profile"
  | "media";

type ApiErrorPayload = {
  error?: unknown;
  code?: unknown;
  field?: unknown;
  retryable?: unknown;
  accountRestricted?: unknown;
  reason?: unknown;
  rule?: unknown;
  mediaIndex?: unknown;
};

const isField = (value: unknown): value is ApiErrorField =>
  value === "caption" ||
  value === "topics" ||
  value === "meetupAt" ||
  value === "profile" ||
  value === "media";

const isCode = (value: unknown): value is ApiErrorCode =>
  value === "moderation_blocked" ||
  value === "moderation_unavailable" ||
  value === "feature_disabled" ||
  value === "rate_limited" ||
  value === "validation_error" ||
  value === "unauthorized" ||
  value === "forbidden" ||
  value === "conflict" ||
  value === "not_found" ||
  value === "internal_error";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode | null;
  readonly field: ApiErrorField | null;
  readonly retryable: boolean;
  readonly retryAfterSeconds: number | null;
  readonly accountRestricted: boolean;
  // The specific cause, which the app shows in the interface language.
  readonly reason: string | null;
  // The Terms rule an automatic rejection names.
  readonly rule: ModerationRule | null;
  /** Which picture of a post with several the error is about, from 0. */
  readonly mediaIndex: number | null;

  constructor(options: {
    message: string;
    status: number;
    code?: ApiErrorCode | null;
    field?: ApiErrorField | null;
    retryable?: boolean;
    retryAfterSeconds?: number | null;
    accountRestricted?: boolean;
    reason?: string | null;
    rule?: ModerationRule | null;
    mediaIndex?: number | null;
  }) {
    super(options.message);
    this.name = "ApiRequestError";
    this.status = options.status;
    this.code = options.code ?? null;
    this.field = options.field ?? null;
    this.retryable = options.retryable ?? false;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.accountRestricted = options.accountRestricted ?? false;
    this.reason = options.reason ?? null;
    this.rule = options.rule ?? null;
    this.mediaIndex = options.mediaIndex ?? null;
  }

  static async fromResponse(response: Response) {
    const body = await response.text();
    let payload: ApiErrorPayload = {};
    try {
      const parsed: unknown = JSON.parse(body);
      if (parsed && typeof parsed === "object") payload = parsed as ApiErrorPayload;
    } catch {
      // A non-JSON error remains readable through the legacy text fallback.
    }
    const retryAfterHeader = response.headers.get("Retry-After");
    const retryAfter =
      retryAfterHeader === null ? Number.NaN : Number(retryAfterHeader);
    return new ApiRequestError({
      message:
        typeof payload.error === "string" && payload.error.trim()
          ? payload.error
          : plainErrorText(body) || `HTTP ${response.status}`,
      status: response.status,
      code: isCode(payload.code) ? payload.code : null,
      field: isField(payload.field) ? payload.field : null,
      retryable: payload.retryable === true,
      retryAfterSeconds:
        Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter : null,
      accountRestricted: payload.accountRestricted === true,
      reason:
        typeof payload.reason === "string" && /^[a-z_]{1,64}$/.test(payload.reason)
          ? payload.reason
          : null,
      rule: isModerationRule(payload.rule) ? payload.rule : null,
      mediaIndex:
        Number.isInteger(payload.mediaIndex) && (payload.mediaIndex as number) >= 0
          ? (payload.mediaIndex as number)
          : null,
    });
  }
}

export const isMediaRejection = (error: unknown): boolean =>
  error instanceof ApiRequestError &&
  error.code === "moderation_blocked" &&
  error.field === "media";

// A proxy error page, such as Cloudflare's HTML for a 502, is not a message.
function plainErrorText(body: string) {
  const text = body.trim();
  if (!text || text.length > 300 || /^</.test(text)) return "";
  return text;
}

// Backend errors and the request.ts timeout and network errors carry a code and
// a Polish message for people. Proxy pages, parse and native errors do not.
// With a language, a known reason or code shows the app's own text; an English
// interface never falls back to the Polish message. Without one (the
// Polish-only admin panel), the message shows as sent.
export const userErrorMessage = (
  error: unknown,
  fallback: string,
  language?: AppLanguage,
): string => {
  if (!(error instanceof ApiRequestError) || error.code === null) return fallback;
  const translated = language ? apiErrorText(error, language) : null;
  if (translated) return translated;
  if (language === "en") return fallback;
  return error.message.trim() ? error.message : fallback;
};
