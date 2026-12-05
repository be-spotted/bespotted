import type { AppLanguage } from "../../app/types";
import { COPY } from "../../i18n/copy";

export const googleLoginErrorMessage = (error: unknown, language: AppLanguage) => {
  const value = error as {
    code?: string;
    message?: string;
    nativeErrorMessage?: string;
    errors?: Array<{ message?: string; longMessage?: string }>;
  };
  const raw = [
    value?.code,
    value?.message,
    value?.errors?.[0]?.message,
    value?.errors?.[0]?.longMessage,
    value?.nativeErrorMessage,
  ]
    .filter(Boolean)
    .join(" ");

  if (
    /Google Sign-In credentials not found|UNREGISTERED_ON_API_CONSOLE|not registered to use OAuth|developer console|redirect url mismatch|redirect uri mismatch|resource_missmatch/i.test(
      raw,
    )
  ) {
    return COPY[language].loginGoogleUnavailable;
  }

  return COPY[language].loginGoogleFailed;
};

export const isGoogleLoginCancellation = (error: unknown) =>
  (error as { code?: string } | null)?.code === "SIGN_IN_CANCELLED";
