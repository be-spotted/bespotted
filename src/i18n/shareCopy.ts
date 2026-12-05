import type { AppLanguage } from "../app/types";
import type { ShareTarget } from "../features/share/shareLinks";

type ShareCopy = Record<ShareTarget, string> &
  Record<"share" | "menu" | "copyLink" | "more" | "subject" | "fallbackText" | "copyFailed", string>;

export const SHARE_COPY: Record<AppLanguage, ShareCopy> = {
  pl: {
    share: "Udostępnij wpis",
    menu: "Udostępnij",
    copyLink: "Kopiuj link",
    whatsapp: "WhatsApp",
    telegram: "Telegram",
    x: "X",
    facebook: "Facebook",
    email: "E-mail",
    more: "Więcej...",
    subject: "Wpis na Bespotted",
    fallbackText: "Zobacz ten wpis na Bespotted",
    copyFailed: "Nie udało się skopiować linku.",
  },
  en: {
    share: "Share post",
    menu: "Share",
    copyLink: "Copy link",
    whatsapp: "WhatsApp",
    telegram: "Telegram",
    x: "X",
    facebook: "Facebook",
    email: "Email",
    more: "More...",
    subject: "A post on Bespotted",
    fallbackText: "See this post on Bespotted",
    copyFailed: "Could not copy the link.",
  },
};
