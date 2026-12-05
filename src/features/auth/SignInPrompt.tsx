import { useAuth } from "@clerk/expo";
import React from "react";
import { Linking, Text } from "react-native";

import type { AppLanguage } from "../../app/types";
import { COPY } from "../../i18n/copy";
import { AGE_LINE, LEGAL_LINK_LABEL } from "../../i18n/legalCopy";
import { SIGN_IN_PROMPT_COPY, signInPromptLine } from "../../i18n/signInPromptCopy";
import { Dialog, DialogText, type, useUiTheme } from "../../ui";
import { legalDocumentUrl } from "../map/legal/legalDocuments";
import { LegalLinks } from "../map/legal/LegalLinks";
import { GoogleSignInButton } from "./GoogleSignInButton";
import { useGoogleSignInFlow } from "./useGoogleSignInFlow";

// webapp/src/features/auth/SignInPrompt.tsx: the one sign-in call to action
// for a guest, a small dialog opened by any control that needs an account.
export function SignInPrompt({
  language,
  reason,
  onClose,
}: {
  language: AppLanguage;
  reason: string | null;
  onClose: () => void;
}) {
  const { colors } = useUiTheme();
  const t = COPY[language];
  const copy = SIGN_IN_PROMPT_COPY[language];
  const { busy, errorMessage, signIn } = useGoogleSignInFlow({ language, onSignedIn: onClose });
  // The guest map can open before Clerk answers; the sign-in waits for it.
  const { isLoaded } = useAuth();

  return (
    <Dialog
      title={copy.title}
      onClose={onClose}
      secondary={{ label: copy.dismiss, onPress: onClose }}
      tertiary={
        reason === "report"
          ? { label: LEGAL_LINK_LABEL[language].report, onPress: () => void Linking.openURL(legalDocumentUrl("report", language)).catch(() => undefined) }
          : undefined
      }
    >
      <DialogText>{signInPromptLine(language, reason)}</DialogText>
      {/* Read before the button that goes to Google, as the law asks. */}
      <LegalLinks language={language} lead={AGE_LINE[language]} documents={["terms", "privacy"]} />
      <GoogleSignInButton label={t.loginWithGoogle} busy={busy || !isLoaded} onPress={() => void signIn()} />
      {errorMessage ? (
        <Text accessibilityLiveRegion="polite" style={[type.caption, { color: colors.danger }]}>
          {errorMessage}
        </Text>
      ) : null}
    </Dialog>
  );
}
