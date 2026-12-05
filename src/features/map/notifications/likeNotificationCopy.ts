import type { AppLanguage, NotificationItem } from "../../../app/types";
import { countLabel } from "../../../i18n/plural";

export const LIKE_NOTIFICATION_KIND = "like";

const LIKE_COPY = {
  pl: {
    single: "Dziękuje za Twój wpis",
    oneOther: "inna osoba dziękują za Twój wpis",
    fewOthers: "inne osoby dziękują za Twój wpis",
    manyOthers: "innych osób dziękuje za Twój wpis",
  },
  en: {
    single: "Thanked your post",
    oneOther: "and 1 other thanked your post",
    manyOthers: (others: number) => `and ${others} others thanked your post`,
  },
} satisfies Record<AppLanguage, unknown>;

/** The line under the thanker's name: one person or "and N others". */
export const likeNotificationText = (item: NotificationItem, language: AppLanguage) => {
  const count = item.spot?.likesCount ?? 1;
  if (count <= 1) return LIKE_COPY[language].single;
  const others = count - 1;
  if (language === "en") {
    return others === 1 ? LIKE_COPY.en.oneOther : LIKE_COPY.en.manyOthers(others);
  }
  const { oneOther, fewOthers, manyOthers } = LIKE_COPY.pl;
  return `i ${countLabel(others, { one: oneOther, few: fewOthers, many: manyOthers })}`;
};
