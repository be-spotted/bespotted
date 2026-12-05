import React from "react";

import type { AppLanguage } from "../../../app/types";
import { SignInPrompt } from "../../auth/SignInPrompt";

type AuthPromptSheetContext = {
  authPromptOpen?: boolean;
  language: AppLanguage;
  onCloseAuthPrompt?: () => void;
};

export function AuthPromptSheet({ ctx }: { ctx: AuthPromptSheetContext }) {
  const { authPromptOpen, language, onCloseAuthPrompt } = ctx;
  if (!authPromptOpen || !onCloseAuthPrompt) return null;
  return <SignInPrompt language={language} reason={null} onClose={onCloseAuthPrompt} />;
}
