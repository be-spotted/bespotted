import type { AppLanguage } from "../app/types";

export const LOGIN_COPY = {
  pl: {
    loginIntro:
      "Zaloguj się, aby odpowiadać innym, zapisywać wpisy i dodawać własne miejsca.",
    loginWithGoogle: "Zaloguj się przez Google",
    loginClose: "Zamknij logowanie",
    loginBack: "Wróć",
    loginSkipLabel: "Przejdź dalej bez logowania",
    loginSkip: "Przejdź dalej",
    loginAgeNotice:
      "Aplikacja jest dla osób 16+. Interakcje wymagają konta i akceptacji zasad.",
    loginGoogleUnavailable:
      "Logowanie Google jest chwilowo niedostępne. Spróbuj ponownie później.",
    loginGoogleFailed: "Nie udało się zalogować przez Google. Spróbuj ponownie.",
    loginAppleFailed: "Nie udało się zalogować przez Apple. Spróbuj ponownie.",
  },
  en: {
    loginIntro:
      "Sign in to reply to others, save posts and add your own places.",
    loginWithGoogle: "Sign in with Google",
    loginClose: "Close sign-in",
    loginBack: "Back",
    loginSkipLabel: "Continue without signing in",
    loginSkip: "Continue",
    loginAgeNotice:
      "The app is for people aged 16 and over. Interactions need an account and acceptance of the rules.",
    loginGoogleUnavailable:
      "Google sign-in is temporarily unavailable. Try again later.",
    loginGoogleFailed: "Could not sign in with Google. Try again.",
    loginAppleFailed: "Could not sign in with Apple. Try again.",
  },
} satisfies Record<AppLanguage, Record<string, string>>;
