import type { AppLanguage } from "../app/types";
import type { SignInFailureKind } from "../features/auth/signInFailure";

type PromptCopy = {
  title: string;
  dismiss: string;
  account: string;
  lines: Record<string, string>;
  fallback: string;
  plain: string;
  failures: Record<Exclude<SignInFailureKind, "unknown">, string>;
};

export const SIGN_IN_PROMPT_COPY: Record<AppLanguage, PromptCopy> = {
  pl: {
    title: "Zaloguj się",
    dismiss: "Nie teraz",
    account: "Konto i ustawienia",
    lines: {
      like: "Żeby dziękować za wpisy, potrzebujesz konta.",
      reply_like: "Żeby dziękować za odpowiedzi, potrzebujesz konta.",
      save: "Żeby zapisywać wpisy, potrzebujesz konta.",
      reply: "Żeby odpowiadać, potrzebujesz konta.",
      follow: "Żeby obserwować ludzi, potrzebujesz konta.",
      messages: "Żeby pisać wiadomości, potrzebujesz konta.",
      report: "Żeby zgłaszać treści, potrzebujesz konta.",
      block: "Żeby blokować ludzi, potrzebujesz konta.",
      notifications: "Powiadomienia są dostępne po zalogowaniu.",
      saved_spots: "Zapisane wpisy są dostępne po zalogowaniu.",
      beta_feedback: "Żeby wysłać opinię, potrzebujesz konta.",
    },
    fallback: "To wymaga konta.",
    plain: "Zaloguj się kontem Google.",
    failures: {
      offline: "Brak internetu. Połącz się i spróbuj ponownie.",
      cookies: "Przeglądarka blokuje pliki cookie. Zezwól na nie dla tej strony i spróbuj ponownie.",
      blocked: "Nie udało się połączyć z logowaniem. Wyłącz blokowanie dla tej strony albo użyj innej przeglądarki.",
    },
  },
  en: {
    title: "Sign in",
    dismiss: "Not now",
    account: "Account and settings",
    lines: {
      like: "You need an account to say thanks.",
      reply_like: "You need an account to say thanks for a reply.",
      save: "You need an account to save posts.",
      reply: "You need an account to reply.",
      follow: "You need an account to follow people.",
      messages: "You need an account to write messages.",
      report: "You need an account to report content.",
      block: "You need an account to block people.",
      notifications: "Notifications are there once you sign in.",
      saved_spots: "Saved posts are there once you sign in.",
      beta_feedback: "You need an account to send feedback.",
    },
    fallback: "This needs an account.",
    plain: "Use your Google account.",
    failures: {
      offline: "You are offline. Connect and try again.",
      cookies: "Your browser blocks cookies. Allow them for this site and try again.",
      blocked: "Could not reach sign-in. Turn off blocking for this site or use another browser.",
    },
  },
};

export const signInPromptLine = (language: AppLanguage, reason: string | null) => {
  const copy = SIGN_IN_PROMPT_COPY[language];
  if (!reason) return copy.plain;
  return copy.lines[reason] ?? copy.fallback;
};
