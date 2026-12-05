export type OnboardingRecord = {
  completedAt: string;
  locationEnabled: boolean;
  version: 1;
};

export const parseOnboardingRecord = (
  value: string | null,
): OnboardingRecord | null => {
  if (!value) return null;

  try {
    const parsed = JSON.parse(value) as Partial<OnboardingRecord>;
    if (
      parsed.version !== 1 ||
      typeof parsed.completedAt !== "string" ||
      !Number.isFinite(new Date(parsed.completedAt).getTime()) ||
      typeof parsed.locationEnabled !== "boolean"
    ) {
      return null;
    }
    return parsed as OnboardingRecord;
  } catch {
    return null;
  }
};
