export type OperationalFlags = {
  feedbackEnabled: boolean;
  spotCreationEnabled: boolean;
  // Off unless the API says otherwise, so an older API never shows messages.
  directMessagesEnabled: boolean;
};

export const DEFAULT_OPERATIONAL_FLAGS: OperationalFlags = {
  feedbackEnabled: true,
  spotCreationEnabled: true,
  directMessagesEnabled: false,
};

export const parseOperationalFlags = (
  value: unknown,
): OperationalFlags | null => {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.feedbackEnabled !== "boolean" ||
    typeof candidate.spotCreationEnabled !== "boolean"
  ) {
    return null;
  }
  return {
    feedbackEnabled: candidate.feedbackEnabled,
    spotCreationEnabled: candidate.spotCreationEnabled,
    directMessagesEnabled: candidate.directMessagesEnabled === true,
  };
};
