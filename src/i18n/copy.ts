import type { AppLanguage } from "../app/types";
import { ACCOUNT_COPY } from "./copyAccount";
import { APPEARANCE_COPY } from "./copyAppearance";
import { COMPOSER_COPY } from "./copyComposer";
import { FEED_COPY } from "./copyFeed";
import { HUBS_COPY } from "./copyHubs";
import { LOGIN_COPY } from "./copyLogin";
import { PROFILE_COPY } from "./copyProfile";
import { SAFETY_COPY } from "./copySafety";
import { SETTINGS_COPY } from "./copySettings";
import { UI_COPY } from "./copyUi";

export const COPY = {
  pl: {
    ...LOGIN_COPY.pl,
    ...SAFETY_COPY.pl,
    ...FEED_COPY.pl,
    ...COMPOSER_COPY.pl,
    ...SETTINGS_COPY.pl,
    ...PROFILE_COPY.pl,
    ...HUBS_COPY.pl,
    ...APPEARANCE_COPY.pl,
    ...ACCOUNT_COPY.pl,
    ...UI_COPY.pl,
  },
  en: {
    ...LOGIN_COPY.en,
    ...SAFETY_COPY.en,
    ...FEED_COPY.en,
    ...COMPOSER_COPY.en,
    ...SETTINGS_COPY.en,
    ...PROFILE_COPY.en,
    ...HUBS_COPY.en,
    ...APPEARANCE_COPY.en,
    ...ACCOUNT_COPY.en,
    ...UI_COPY.en,
  },
} satisfies Record<AppLanguage, Record<string, string>>;
