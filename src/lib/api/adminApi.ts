import type {
  AccountBanInput,
  ModerationInboxItem,
  ModerationInboxTab,
} from "../../features/moderation/types";
import type { ModerationRule } from "../../features/moderation/moderationRules";
import { jsonBody, queryString, readJson, segment, type ApiRequest } from "./request";
import type { AnalyticsRange, AudienceReport, ContentReport } from "./adminAnalyticsTypes";
import type {
  AdminReply,
  AdminSpot,
  AdminSpotListQuery,
  AdminSpotPage,
  AdminStatus,
  OperatorStats,
} from "./types";

export const INBOX_PATHS: Readonly<Record<ModerationInboxTab, string>> = {
  reports: "/api/admin/reports?limit=100",
  automated: "/api/admin/moderation/cases?limit=100",
  hidden: "/api/admin/moderation/hidden",
  restricted: "/api/admin/accounts/restricted",
  feedback: "/api/admin/feedback?limit=100",
};

export type ReportReview = {
  status: "reviewing" | "actioned" | "dismissed";
  action?: "hide_target";
  note?: string;
  notifyAuthor?: false;
  rule?: ModerationRule;
  legalBasis?: string;
};
export type CaseReview = { status: "reviewing" | "approved" | "confirmed"; note?: string };
export type CaseHide = {
  note: string;
  notifyAuthor?: false;
  rule?: ModerationRule;
  legalBasis?: string;
};
export type FeedbackReview = { status: "reviewing" | "resolved" | "dismissed"; note?: string };
export type RestoreTargetInput = {
  targetType: "spot" | "reply";
  targetId: string;
  note: string;
};
export type DirectHideInput = RestoreTargetInput & {
  notifyAuthor?: false;
  rule?: ModerationRule;
  legalBasis?: string;
};
export type ContentAuthorBanInput = AccountBanInput & {
  targetType: "spot" | "reply";
  targetId: string;
};

// `ics` is the calendar's iCalendar text when `status` is "ok".
export type OperatorCalendarReport = {
  status: "ok" | "notConfigured" | "unavailable";
  ics: string | null;
};

export function createAdminApi(request: ApiRequest) {
  return {
    status: async () => readJson<AdminStatus>(await request("/api/admin/status")),
    stats: async (days = 14) =>
      readJson<OperatorStats>(await request(`/api/admin/stats?days=${days}`)),
    listSpots: async (query: AdminSpotListQuery = {}) =>
      readJson<AdminSpotPage>(
        await request(`/api/admin/spots${queryString({ ...query })}`),
      ),
    spot: async (id: string) =>
      readJson<AdminSpot>(await request(`/api/admin/spots/${segment(id)}`)),
    reply: async (id: string) =>
      readJson<AdminReply>(await request(`/api/admin/replies/${segment(id)}`)),
    audience: async (days: AnalyticsRange) =>
      readJson<AudienceReport>(await request(`/api/admin/analytics/audience?days=${days}`)),
    content: async (days: AnalyticsRange) =>
      readJson<ContentReport>(await request(`/api/admin/analytics/content?days=${days}`)),
    calendar: async () =>
      readJson<OperatorCalendarReport>(await request("/api/admin/calendar")),
    inbox: async (tab: ModerationInboxTab): Promise<ModerationInboxItem[]> => {
      const result = await readJson<unknown>(await request(INBOX_PATHS[tab]));
      return Array.isArray(result) ? (result as ModerationInboxItem[]) : [];
    },
    reviewReport: async (id: string, review: ReportReview) => {
      await request(`/api/admin/reports/${segment(id)}`, jsonBody("PATCH", review));
    },
    reviewCase: async (id: string, review: CaseReview) => {
      await request(
        `/api/admin/moderation/cases/${segment(id)}`,
        jsonBody("PATCH", review),
      );
    },
    hideCaseTarget: async (id: string, input: CaseHide) => {
      await request(
        `/api/admin/moderation/cases/${segment(id)}/hide`,
        jsonBody("POST", input),
      );
    },
    restoreTarget: async (input: RestoreTargetInput) => {
      await request("/api/admin/moderation/actions/restore", jsonBody("POST", input));
    },
    hideTarget: async (input: DirectHideInput) => {
      await request("/api/admin/moderation/actions/hide", jsonBody("POST", input));
    },
    banContentAuthor: async (input: ContentAuthorBanInput) => {
      await request("/api/admin/moderation/actions/ban-author", jsonBody("POST", input));
    },
    banReportAuthor: async (reportId: string, input: AccountBanInput) => {
      await request(
        `/api/admin/reports/${segment(reportId)}/account-restriction/ban`,
        jsonBody("POST", input),
      );
    },
    restoreAccount: async (userId: string, input: AccountBanInput) => {
      await request(
        `/api/admin/accounts/${segment(userId)}/restriction`,
        jsonBody("POST", input),
      );
    },
    reviewFeedback: async (id: string, review: FeedbackReview) => {
      await request(`/api/admin/feedback/${segment(id)}`, jsonBody("PATCH", review));
    },
  };
}

export type AdminApi = ReturnType<typeof createAdminApi>;
