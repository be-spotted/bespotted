import { getLocales } from "expo-localization";

import type { AppLanguage } from "../app/types";
import { languageForLocale } from "./languageForLocale";

export const defaultAppLanguage = (): AppLanguage =>
  languageForLocale(getLocales()[0]?.languageCode);
