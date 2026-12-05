import Constants from "expo-constants";
import { useCallback, useState } from "react";

import type { AnalyticsProperties } from "../../lib/analytics";
import { ApiRequestError } from "../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../lib/api/client";
import { useOperationalFlags } from "../../lib/OperationalFlagsProvider";
import { SUPPORT_COPY } from "./supportCopy";

export type FeedbackFormInput = {
  analytics: {
    captureReportedBug: (properties?: AnalyticsProperties) => void;
  };
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  language: "pl" | "en";
  readOnlyGuest: boolean;
  requireAuth: (reason: string) => boolean;
  setSettingsOpen: (open: boolean) => void;
  setSnack: (message: string) => void;
  // The thanks next to the control the note hung on, in place of a toast.
  thanks?: () => void;
  track: (event: string, properties?: AnalyticsProperties) => void;
};

type FeedbackError = "rate_limited" | "send_failed" | null;
type FeedbackSource = "map_flag" | "account_menu";

// The bug and idea form behind the map flag, for every signed-in account.
export function useFeedbackForm(input: FeedbackFormInput) {
  const operationalFlags = useOperationalFlags();
  const feedbackAvailable = operationalFlags.feedbackEnabled;
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackError, setFeedbackError] = useState<FeedbackError>(null);
  const [feedbackSending, setFeedbackSending] = useState(false);
  const [feedbackSource, setFeedbackSource] =
    useState<FeedbackSource>("map_flag");
  const authenticated =
    !input.demo && !input.readOnlyGuest && Boolean(input.currentUserId);

  const closeFeedback = useCallback(() => setFeedbackOpen(false), []);
  const clearFeedbackError = useCallback(() => setFeedbackError(null), []);

  const openFeedback = useCallback((source: FeedbackSource = "map_flag") => {
    if (input.demo) return;
    if (!feedbackAvailable) {
      input.setSnack(
        input.language === "pl"
          ? "Formularz feedbacku jest chwilowo niedostępny."
          : "The feedback form is temporarily unavailable.",
      );
      return;
    }
    if (!authenticated) {
      input.requireAuth("beta_feedback");
      return;
    }
    setFeedbackError(null);
    setFeedbackSource(source);
    input.setSettingsOpen(false);
    setFeedbackOpen(true);
    input.track("feedback_form_opened", { form_source: source });
  }, [
    authenticated,
    input.demo,
    input.language,
    input.requireAuth,
    input.setSettingsOpen,
    input.setSnack,
    input.track,
    feedbackAvailable,
  ]);

  const submitFeedback = useCallback(
    async (category: "bug" | "idea" | "other", message: string) => {
      const trimmed = message.trim();
      if (trimmed.length < 3 || feedbackSending) return false;
      setFeedbackError(null);
      setFeedbackSending(true);
      try {
        await input.api.account.sendFeedback({
          category,
          message: trimmed,
          appVersion: Constants.expoConfig?.version ?? "unknown",
        });
        input.track("feedback_submitted", {
          category,
          form_source: feedbackSource,
          message_length: trimmed.length,
        });
        if (category === "idea") {
          input.track("feature_request_submitted", {
            form_source: feedbackSource,
            message_length: trimmed.length,
            report_stored: true,
          });
        }
        if (category === "bug") {
          input.analytics.captureReportedBug({
            error_surface: "feedback_form",
            form_source: feedbackSource,
            message_length: trimmed.length,
            report_stored: true,
          });
        }
        if (input.thanks) input.thanks();
        else input.setSnack(SUPPORT_COPY[input.language].feedbackSent);
        setFeedbackOpen(false);
        return true;
      } catch (error) {
        if (error instanceof ApiRequestError && error.code === "feature_disabled") {
          setFeedbackError(null);
          setFeedbackOpen(false);
          input.setSnack(
            input.language === "pl"
              ? "Formularz feedbacku jest chwilowo niedostępny."
              : "The feedback form is temporarily unavailable.",
          );
          return false;
        }
        const nextError =
          error instanceof ApiRequestError && error.code === "rate_limited"
            ? "rate_limited"
            : "send_failed";
        setFeedbackError(nextError);
        input.setSnack(
          nextError === "rate_limited"
            ? SUPPORT_COPY[input.language].feedbackRateLimited
            : SUPPORT_COPY[input.language].feedbackFailed,
        );
        return false;
      } finally {
        setFeedbackSending(false);
      }
    }, [
      input.analytics,
      input.api,
      input.language,
      input.setSnack,
      input.thanks,
      input.track,
      feedbackSending,
      feedbackSource,
    ]);

  return {
    clearFeedbackError,
    closeFeedback,
    feedbackAvailable,
    feedbackError,
    feedbackOpen,
    feedbackSending,
    openFeedback,
    submitFeedback,
  };
}
