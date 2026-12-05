import type { AppLanguage } from "../../../app/types";

// Polish and English text of the notices about moderation decisions.
type Locale = {
  hiddenSpot: string;
  hiddenReply: string;
  restoredSpot: { title: string; body: string };
  restoredReply: { title: string; body: string };
  hiddenTitleSpot: string;
  hiddenTitleReply: string;
  hiddenSpotStated: string;
  hiddenReplyStated: string;
  ruleGround: (label: string) => string;
  illegalGround: (basis: string) => string;
  foundByAlert: string;
  foundByReport: string;
  appealLead: string;
  appealTail: string;
  referenceLabel: string;
  openPost: string;
  approvedTitle: string;
  approved: (until: string, samePost: boolean) => string;
  approvedExpired: (until: string) => string;
  approvedQuoted: (quote: string, until: string, samePost: boolean) => string;
  outcomeDismissedQuoted: (quote: string) => string;
  outcomeActionedQuoted: Record<"spot" | "reply", (quote: string) => string>;
  outcomeReviewed: string;
  approvedGone: string;
  approvedPlain: string;
  subject: string;
  outcomeTitle: string;
  outcomeActioned: Record<"spot" | "reply" | "user", string>;
  outcomeDismissed: Record<"spot" | "reply" | "user", string>;
  outcomeAppealLead: string;
  outcomeAppealTail: string;
  reportReferenceLabel: string;
  reportSubject: string;
};

export const LOCALES = {
  pl: {
    hiddenTitleSpot: "Wpis został ukryty",
    hiddenTitleReply: "Odpowiedź została ukryta",
    hiddenSpot: "Po sprawdzeniu moderacja ukryła ten wpis, bo nie spełnia zasad Bespotted.",
    hiddenReply: "Po sprawdzeniu moderacja ukryła tę odpowiedź, bo nie spełnia zasad Bespotted.",
    hiddenSpotStated: "Moderator ukrył ten wpis. Inne osoby już go nie widzą.",
    hiddenReplyStated: "Moderator ukrył tę odpowiedź. Inne osoby już jej nie widzą.",
    ruleGround: (label) => `Powód: narusza zasadę Regulaminu „${label}”.`,
    illegalGround: (basis) => `Powód: treść jest nielegalna (${basis}).`,
    foundByAlert: "Treść wskazał automatyczny system. Decyzję podjął człowiek.",
    foundByReport: "Treść zgłosił inny użytkownik. Decyzję podjął człowiek.",
    appealLead: "Jeśli uważasz, że to pomyłka, napisz na ",
    appealTail:
      ". Podaj numer treści z tego powiadomienia. Odpowiadamy co do zasady w 14 dni.",
    referenceLabel: "Numer treści: ",
    openPost: "Zobacz wpis",
    restoredSpot: {
      title: "Ukrycie wpisu zniesione",
      body: "Moderacja zniosła ukrycie tego wpisu. Nic nie musisz robić.",
    },
    restoredReply: {
      title: "Ukrycie odpowiedzi zniesione",
      body: "Moderacja zniosła ukrycie tej odpowiedzi. Nic nie musisz robić.",
    },
    approvedTitle: "Tekst zatwierdzony",
    approved: (until, samePost) =>
      `Możesz go wysłać ponownie do ${until}${
        samePost ? ", tylko przy tym samym wpisie" : ""
      }.`,
    approvedExpired: (until) => `Termin na ponowne wysłanie minął ${until}.`,
    approvedQuoted: (quote, until, samePost) =>
      `Możesz ponownie wysłać „${quote}” do ${until}${samePost ? ", tylko przy tym samym wpisie" : ""}.`,
    outcomeDismissedQuoted: (quote) => `Nie ukryto: „${quote}”.`,
    outcomeActionedQuoted: {
      spot: (quote) => `Wpis ukryty: „${quote}”.`,
      reply: (quote) => `Odpowiedź ukryta: „${quote}”.`,
    },
    outcomeReviewed: "Twoje zgłoszenie sprawdził moderator. Dziękujemy.",
    approvedGone: "Wpis, do którego należał, nie jest już dostępny.",
    approvedPlain: "Twój tekst został zatwierdzony.",
    subject: "Odwołanie, numer treści",
    outcomeTitle: "Zgłoszenie rozpatrzone",
    outcomeActioned: {
      spot: "Zgłoszony wpis został ukryty.",
      reply: "Zgłoszona odpowiedź została ukryta.",
      user: "Zgłoszone konto zostało ograniczone.",
    },
    outcomeDismissed: {
      spot: "Zgłoszony wpis nie został ukryty.",
      reply: "Zgłoszona odpowiedź nie została ukryta.",
      user: "Zgłoszone konto nie zostało ograniczone.",
    },
    outcomeAppealLead: "Jeśli się nie zgadzasz, napisz na ",
    outcomeAppealTail:
      ". Podaj numer zgłoszenia z tego powiadomienia. Odpowiadamy co do zasady w 14 dni.",
    reportReferenceLabel: "Numer zgłoszenia: ",
    reportSubject: "Odwołanie, numer zgłoszenia",
  },
  en: {
    hiddenTitleSpot: "Your post was hidden",
    hiddenTitleReply: "Your reply was hidden",
    hiddenSpot:
      "After a review, moderation hid this post because it does not meet the Bespotted rules.",
    hiddenReply:
      "After a review, moderation hid this reply because it does not meet the Bespotted rules.",
    hiddenSpotStated: "A moderator hid this post. Other people can no longer see it.",
    hiddenReplyStated: "A moderator hid this reply. Other people can no longer see it.",
    ruleGround: (label) => `Reason: it breaks the Terms rule "${label}".`,
    illegalGround: (basis) => `Reason: the content is illegal (${basis}).`,
    foundByAlert: "An automatic system flagged it. A person made the decision.",
    foundByReport: "Another user reported it. A person made the decision.",
    appealLead: "If you think this is a mistake, email ",
    appealTail:
      ". Include the content reference from this notice. We normally reply within 14 days.",
    referenceLabel: "Content reference: ",
    openPost: "View post",
    restoredSpot: {
      title: "The hide on your post was lifted",
      body: "Moderation lifted the hide on this post. You do not need to do anything.",
    },
    restoredReply: {
      title: "The hide on your reply was lifted",
      body: "Moderation lifted the hide on this reply. You do not need to do anything.",
    },
    approvedTitle: "Text approved",
    approved: (until, samePost) =>
      `You can send it again until ${until}${
        samePost ? ", only on the same post" : ""
      }.`,
    approvedExpired: (until) => `The time to send it again ended ${until}.`,
    approvedQuoted: (quote, until, samePost) =>
      `You can send "${quote}" again until ${until}${samePost ? ", only on the same post" : ""}.`,
    outcomeDismissedQuoted: (quote) => `Not hidden: "${quote}".`,
    outcomeActionedQuoted: {
      spot: (quote) => `Post hidden: "${quote}".`,
      reply: (quote) => `Reply hidden: "${quote}".`,
    },
    outcomeReviewed: "A moderator reviewed your report. Thank you.",
    approvedGone: "The post it belonged to is no longer available.",
    approvedPlain: "Your text was approved.",
    subject: "Appeal, content reference",
    outcomeTitle: "Report reviewed",
    outcomeActioned: {
      spot: "The post you reported was hidden.",
      reply: "The reply you reported was hidden.",
      user: "The account you reported was restricted.",
    },
    outcomeDismissed: {
      spot: "The post you reported was not hidden.",
      reply: "The reply you reported was not hidden.",
      user: "The account you reported was not restricted.",
    },
    outcomeAppealLead: "If you disagree, email ",
    outcomeAppealTail:
      ". Include the report reference from this notice. We normally reply within 14 days.",
    reportReferenceLabel: "Report reference: ",
    reportSubject: "Appeal, report reference",
  },
} satisfies Record<AppLanguage, Locale>;
