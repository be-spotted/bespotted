import type { AppLanguage } from "../app/types";
import { EVENT_VISIBLE_AFTER_START_HOURS } from "../features/spots/eventTime";

export const COMPOSER_OPTION_COPY: Record<
  AppLanguage,
  {
    options: string;
    event: string;
    later: string;
    anonymous: string;
    off: string;
    opensMenu: string;
    eventOff: string;
    laterOff: string;
    lifetimeCustom: string;
    eventAt: (when: string) => string;
    laterAt: (when: string) => string;
    anonymousShort: string;
    more: string;
    less: string;
    lifetimeByEvent: string;
    lifetimeAfterStart: string;
    anonymousIsPublic: string;
    movePlace: string;
  }
> = {
  pl: {
    options: "Opcje wpisu",
    event: "Wydarzenie",
    later: "Później",
    anonymous: "Anonimowo",
    off: "wyłączone",
    opensMenu: "Otwiera menu",
    eventOff: "Bez wydarzenia",
    laterOff: "Publikuj od razu",
    lifetimeCustom: "Własny…",
    eventAt: (when) => `Wydarzenie: ${when}.`,
    laterAt: (when) => `Publikacja: ${when}.`,
    anonymousShort:
      "Inni nie zobaczą, kto pisze. Bespotted zna autora i musi go ujawnić, gdy wymaga tego prawo.",
    more: "Więcej",
    less: "Mniej",
    lifetimeByEvent: `Wydarzenie znika ${EVENT_VISIBLE_AFTER_START_HOURS} godz. po starcie.`,
    lifetimeAfterStart: `${EVENT_VISIBLE_AFTER_START_HOURS} h po starcie`,
    anonymousIsPublic: "Anonimowe wpisy są zawsze publiczne.",
    movePlace: "Zmień",
  },
  en: {
    options: "Post options",
    event: "Event",
    later: "Later",
    anonymous: "Anonymous",
    off: "off",
    opensMenu: "Opens a menu",
    eventOff: "No event",
    laterOff: "Publish now",
    lifetimeCustom: "Custom…",
    eventAt: (when) => `Event: ${when}.`,
    laterAt: (when) => `Publishes: ${when}.`,
    anonymousShort:
      "Others won't see who you are. Bespotted knows the author and must disclose it when the law requires.",
    more: "More",
    less: "Less",
    lifetimeByEvent: `An event disappears ${EVENT_VISIBLE_AFTER_START_HOURS} h after it starts.`,
    lifetimeAfterStart: `${EVENT_VISIBLE_AFTER_START_HOURS} h after start`,
    anonymousIsPublic: "Anonymous posts are always public.",
    movePlace: "Change",
  },
};
