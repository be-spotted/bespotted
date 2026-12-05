import type { AccountRestriction, AppLanguage } from "../../app/types";
import { formatDate, localeFor } from "../../lib/dateFormat";
import { isModerationRule, RULE_LABELS } from "./moderationRules";

export const ACCOUNT_RESTRICTED_KIND = "account_restricted";
export const ACCOUNT_RESTORED_KIND = "account_restored";

type Locale = {
  title: string;
  scope: string;
  since: (date: string) => string;
  duration: string;
  facts: (facts: string) => string;
  rule: (label: string) => string;
  illegal: (basis: string) => string;
  noRule: string;
  automated: string;
  manual: string;
  appealLead: string;
  appealTail: string;
  referenceLabel: string;
  subject: string;
  appealAction: string;
  close: string;
  restoredTitle: string;
  restoredBody: string;
};

// The statement of reasons a banned account gets (DSA Art. 17). The appeal
// and complaint lines follow Terms sections 06 and 07.
export const ACCOUNT_RESTRICTION_COPY = {
  pl: {
    title: "Twoje konto jest ograniczone",
    scope:
      "Moderator ograniczył Twoje konto. Nie możesz publikować, odpowiadać, reagować, obserwować, pisać wiadomości ani zmieniać profilu. Nadal możesz czytać, zgłaszać treści, pobrać i usunąć swoje dane.",
    since: (date) => `Od ${date}.`,
    duration:
      "Ograniczenie nie ma daty końca. Trwa, dopóki moderator go nie zniesie, na przykład po odwołaniu.",
    facts: (facts) => `Co się stało: ${facts}`,
    rule: (label) => `Naruszona zasada Regulaminu: „${label}”.`,
    illegal: (basis) => `Podstawa: treść nielegalna (${basis}).`,
    noRule: "Powód: konto nie spełniało zasad Bespotted.",
    automated: "Naruszenie wskazał automatyczny system. Decyzję podjął człowiek.",
    manual: "Decyzję podjął człowiek, bez użycia środków automatycznych.",
    appealLead: "Jeśli uważasz, że to pomyłka, napisz na ",
    appealTail:
      ". Podaj numer decyzji. Odpowiadamy co do zasady w 14 dni. Możesz też złożyć skargę do Prezesa Urzędu Komunikacji Elektronicznej, krajowego koordynatora do spraw usług cyfrowych, albo dochodzić swoich praw przed sądem.",
    referenceLabel: "Numer decyzji: ",
    subject: "Odwołanie, numer decyzji",
    appealAction: "Napisz odwołanie",
    close: "Zamknij",
    restoredTitle: "Ograniczenie konta zostało zniesione",
    restoredBody:
      "Moderacja zniosła ograniczenie Twojego konta. Możesz znów publikować. Nic nie musisz robić.",
  },
  en: {
    title: "Your account is restricted",
    scope:
      "A moderator restricted your account. You cannot post, reply, react, follow, send messages or change your profile. You can still read, report content, and download or delete your data.",
    since: (date) => `Since ${date}.`,
    duration:
      "The restriction has no end date. It lasts until a moderator lifts it, for example after an appeal.",
    facts: (facts) => `What happened: ${facts}`,
    rule: (label) => `Terms rule broken: "${label}".`,
    illegal: (basis) => `Ground: illegal content (${basis}).`,
    noRule: "Reason: the account did not meet the Bespotted rules.",
    automated: "An automatic system flagged it. A person made the decision.",
    manual: "A person made this decision without automated means.",
    appealLead: "If you think this is a mistake, email ",
    appealTail:
      ". Include the decision reference. We normally reply within 14 days. You can also complain to the President of the Office of Electronic Communications (UKE), the Polish Digital Services Coordinator, or go to court.",
    referenceLabel: "Decision reference: ",
    subject: "Appeal, decision reference",
    appealAction: "Write an appeal",
    close: "Close",
    restoredTitle: "The restriction on your account was lifted",
    restoredBody:
      "Moderation lifted the restriction on your account. You can post again. You do not need to do anything.",
  },
} satisfies Record<AppLanguage, Locale>;

type Ground = Pick<AccountRestriction, "rule" | "legalBasis" | "facts" | "automatedDetection">;

const sentence = (text: string) => (/[.?!…]$/.test(text) ? text : `${text}.`);

// Bans from before the rule was stored have no rule and no facts.
export function accountRestrictionBody(ground: Ground, language: AppLanguage, since?: string) {
  return accountRestrictionParts(ground, language, since).join(" ");
}

/** The same statement as separate sentences: scope, time, facts, ground, who decided. */
export function accountRestrictionParts(ground: Ground, language: AppLanguage, since?: string): string[] {
  const copy = ACCOUNT_RESTRICTION_COPY[language];
  const rule = ground.rule;
  const facts = ground.facts?.trim();
  return [
    copy.scope,
    since ? `${copy.since(formatDate(since, localeFor(language), "dateLongTime"))} ${copy.duration}` : copy.duration,
    facts ? sentence(copy.facts(facts)) : "",
    !isModerationRule(rule)
      ? copy.noRule
      : rule === "illegal_content" && ground.legalBasis
        ? copy.illegal(ground.legalBasis)
        : copy.rule(RULE_LABELS[language][rule]),
    ground.automatedDetection ? copy.automated : copy.manual,
  ].filter(Boolean);
}

export const accountAppealUrl = (email: string, reference: string | null | undefined, language: AppLanguage) =>
  `mailto:${email}${
    reference
      ? `?subject=${encodeURIComponent(`${ACCOUNT_RESTRICTION_COPY[language].subject}: ${reference}`)}`
      : ""
  }`;

// The whole statement as one dialog: title, plain text and an appeal action.
export function accountRestrictionDialog(
  restriction: AccountRestriction,
  language: AppLanguage,
  email: string,
) {
  const copy = ACCOUNT_RESTRICTION_COPY[language];
  return {
    title: copy.title,
    message: [
      accountRestrictionBody(restriction, language, restriction.restrictedAt),
      `${copy.appealLead}${email}${copy.appealTail}`,
      `${copy.referenceLabel}${restriction.reference}`,
    ].join("\n\n"),
    appealLabel: copy.appealAction,
    appealUrl: accountAppealUrl(email, restriction.reference, language),
    closeLabel: copy.close,
  };
}
