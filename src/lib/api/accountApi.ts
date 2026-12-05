import type { AccountRestriction, NotificationItem } from "../../app/types";
import type { UnreadMessages } from "./messagesApi";
import { jsonBody, queryString, readJson, type ApiRequest } from "./request";
import type {
  AnalyticsConsentResult,
  FeedbackInput,
  FeedbackResult,
  LegalAcceptance,
  LegalAcceptanceInput,
  LegalAcceptanceStatus,
  LegalVersion,
  ReportInput,
  ReportResult,
} from "./types";

export type Inbox = {
  notifications: NotificationItem[];
  // Null while the operator keeps private messages off.
  messages: UnreadMessages | null;
};

export function createAccountApi(request: ApiRequest) {
  return {
    legalVersion: async () =>
      readJson<LegalVersion>(await request("/api/legal/version")),
    acceptLegal: async (input: LegalAcceptanceInput) =>
      readJson<LegalAcceptance>(
        await request("/api/legal/acceptance", jsonBody("POST", input)),
      ),
    legalAcceptance: async () =>
      readJson<LegalAcceptanceStatus>(await request("/api/legal/acceptance")),
    setAnalyticsConsent: async (granted: boolean) =>
      readJson<AnalyticsConsentResult>(
        await request(
          "/api/legal/analytics-consent",
          jsonBody("PUT", { granted }),
        ),
      ),
    // The notification list and the message badge in one poll.
    inbox: async (limit: number, includeMentions = false, includeOperator = true) =>
      readJson<Inbox>(
        await request(
          `/api/inbox${queryString({ limit, includeOperator: includeOperator || undefined, includeModeration: true, includeAccount: true, includeMentions: includeMentions || undefined, includeReplies: true, includeLikes: true, includeEventReminders: true })}`,
        ),
      ),
    markNotificationsRead: async (spotId?: string, id?: string) => {
      await request(
        `/api/notifications${queryString({ includeModeration: true, includeAccount: true, spotId, id })}`,
        { method: "POST" },
      );
    },
    dismissNotification: async (id: string) => {
      await request(`/api/notifications/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
    clearNotifications: async () => {
      await request("/api/notifications", { method: "DELETE" });
    },
    restriction: async () =>
      (
        await readJson<{ restriction?: AccountRestriction | null }>(
          await request("/api/users/me/restriction"),
        )
      ).restriction ?? null,
    report: async (input: ReportInput) =>
      readJson<ReportResult>(await request("/api/reports", jsonBody("POST", input))),
    sendFeedback: async (input: FeedbackInput) =>
      readJson<FeedbackResult>(
        await request("/api/feedback", jsonBody("POST", input)),
      ),
  };
}

