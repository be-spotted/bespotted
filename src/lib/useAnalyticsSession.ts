import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";

import {
  createAnalyticsSession,
  finishAnalyticsSession,
  pauseAnalyticsSession,
  recordAnalyticsError,
  recordAnalyticsEvent,
  recordBugReport,
  resumeAnalyticsSession,
  type AnalyticsSessionMetrics,
  type SessionEventProperties,
} from "./analyticsSessionMetrics";

type SessionSummarySender = (properties: SessionEventProperties) => void;

export function useAnalyticsSession({
  enabled,
  sendSummary,
}: {
  enabled: boolean;
  sendSummary: SessionSummarySender;
}) {
  const enabledRef = useRef(enabled);
  const metricsRef = useRef<AnalyticsSessionMetrics | null>(null);
  const sendSummaryRef = useRef(sendSummary);

  enabledRef.current = enabled;
  sendSummaryRef.current = sendSummary;

  const ensureActiveSession = useCallback(() => {
    if (!enabledRef.current || AppState.currentState !== "active") return null;
    metricsRef.current ??= createAnalyticsSession();
    return metricsRef.current;
  }, []);

  useEffect(() => {
    if (!enabled) {
      metricsRef.current = null;
      return;
    }
    ensureActiveSession();
  }, [enabled, ensureActiveSession]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (!enabledRef.current) return;
      const current = metricsRef.current;
      if (nextState === "active") {
        if (current) resumeAnalyticsSession(current);
        else metricsRef.current = createAnalyticsSession();
        return;
      }
      if (nextState === "inactive") {
        if (current) pauseAnalyticsSession(current);
        return;
      }
      if (nextState === "background" && current) {
        sendSummaryRef.current(
          finishAnalyticsSession(current, "background"),
        );
        metricsRef.current = null;
      }
    });
    return () => subscription.remove();
  }, []);

  const recordEvent = useCallback(
    (event: string, properties?: SessionEventProperties) => {
      const current = ensureActiveSession();
      if (current) recordAnalyticsEvent(current, event, properties);
    },
    [ensureActiveSession],
  );

  const recordError = useCallback(() => {
    const current = ensureActiveSession();
    if (current) recordAnalyticsError(current);
  }, [ensureActiveSession]);

  const recordReportedBug = useCallback(() => {
    const current = ensureActiveSession();
    if (current) recordBugReport(current);
  }, [ensureActiveSession]);

  return { recordError, recordEvent, recordReportedBug };
}
