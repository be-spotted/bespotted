import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

import type { AppLanguage } from "../../app/types";
import { defaultAppLanguage } from "../../i18n/defaultAppLanguage";
import { SETTINGS_STORE } from "../../lib/configConstants";
import { resolveStoredSettings } from "../map/settings/storedSettings";

/** The language chosen in Settings, else the device's. */
export async function storedLoginLanguage(): Promise<AppLanguage> {
  try {
    const value = await AsyncStorage.getItem(SETTINGS_STORE);
    return resolveStoredSettings(value, [], false).language ?? defaultAppLanguage();
  } catch {
    return defaultAppLanguage();
  }
}

export function useLoginLanguage(preferred?: AppLanguage): AppLanguage {
  const [stored, setStored] = useState<AppLanguage>(defaultAppLanguage);

  useEffect(() => {
    if (preferred) return;
    let active = true;
    void storedLoginLanguage().then((language) => {
      if (active) setStored(language);
    });
    return () => {
      active = false;
    };
  }, [preferred]);

  return preferred ?? stored;
}
