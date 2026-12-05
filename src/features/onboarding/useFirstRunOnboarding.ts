import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

import { ONBOARDING_STORE } from "../../lib/config";
import {
  parseOnboardingRecord,
  type OnboardingRecord,
} from "./onboardingState";

export function useFirstRunOnboarding() {
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingLoaded, setOnboardingLoaded] = useState(true);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(ONBOARDING_STORE)
      .then((value) => {
        if (!value) {
          const record: OnboardingRecord = {
            completedAt: new Date().toISOString(),
            locationEnabled: true,
            version: 1,
          };
          void AsyncStorage.setItem(ONBOARDING_STORE, JSON.stringify(record));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setOnboardingLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const completeOnboarding = useCallback(async (locationEnabled: boolean) => {
    const record: OnboardingRecord = {
      completedAt: new Date().toISOString(),
      locationEnabled,
      version: 1,
    };
    await AsyncStorage.setItem(ONBOARDING_STORE, JSON.stringify(record));
    setOnboardingOpen(false);
  }, []);

  return { completeOnboarding, onboardingLoaded, onboardingOpen };
}
