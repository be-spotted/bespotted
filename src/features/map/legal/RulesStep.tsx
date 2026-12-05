import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";

import type { AppLanguage } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { AGE_CONFIRM } from "../../../i18n/legalCopy";
import { Avatar, Dialog, DialogText, Switch, TextField, space, type, useUiTheme } from "../../../ui";
import { SIGN_IN_PROMPT_COPY } from "../../../i18n/signInPromptCopy";
import { signOutAndForget } from "../account/accountCaches";
import { LegalLinks } from "./LegalLinks";
import type { LegalGate } from "./useLegalGate";

export type RulesStepContext = Pick<
  LegalGate,
  | "acceptLegal"
  | "changeFirstRunHandle"
  | "firstRunAvatarUrl"
  | "firstRunHandle"
  | "firstRunHandleError"
  | "firstRunHandleOpen"
  | "legalGateOpen"
  | "setLegalGateOpen"
  | "setLegalOpen"
  | "setSignInAvatarAccepted"
  | "signInAvatarAccepted"
  | "tidyFirstRunHandle"
> & {
  clerk?: { signOut: () => unknown } | null;
  currentUserId: string;
  language: AppLanguage;
  readOnlyGuest: boolean;
  requireAuth: (reason: string) => boolean;
  t: (typeof COPY)[AppLanguage];
};

const HANDLE_MAX = 20;
const AVATAR_SIZE = 40;

// webapp/src/features/legal/LegalSheet.tsx, the rules an account accepts
// after signing in. The age is confirmed on its own switch, because the Terms
// promise an age confirmation and the server stores it.
export function RulesStep({ ctx }: { ctx: RulesStepContext }) {
  const { colors } = useUiTheme();
  const { language, t } = ctx;
  const guest = ctx.readOnlyGuest;
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [accepting, setAccepting] = useState(false);
  useEffect(() => {
    if (!ctx.legalGateOpen) setAgeConfirmed(false);
  }, [ctx.legalGateOpen]);

  const close = () => {
    ctx.setLegalOpen(false);
    ctx.setLegalGateOpen(false);
  };
  // Rules are accepted or the account is not used: leaving the step signs out.
  const decline = () => {
    close();
    void signOutAndForget(ctx.clerk, ctx.currentUserId).catch(() => undefined);
  };
  const accept = async () => {
    if (guest) {
      close();
      ctx.requireAuth("legal_acceptance");
      return;
    }
    setAccepting(true);
    try {
      await ctx.acceptLegal(ageConfirmed);
    } finally {
      setAccepting(false);
    }
  };

  return (
    <Dialog
      title={t.legalTitle}
      onClose={guest ? close : decline}
      secondary={guest ? { label: SIGN_IN_PROMPT_COPY[language].dismiss, onPress: close } : { label: t.legalDecline, onPress: decline }}
      primary={{
        label: guest ? t.signInToAcceptLegal : t.legalAccept,
        loading: accepting,
        disabled: (!guest && !ageConfirmed) || accepting,
        onPress: () => void accept(),
      }}
    >
      {[t.legalAge, t.legalTerms, t.legalPrivacy, t.legalRights, t.legalContact].map((line) => (
        <DialogText key={line}>{line}</DialogText>
      ))}
      <LegalLinks language={language} documents={["terms", "privacy", "childSafety"]} />
      {ctx.firstRunHandleOpen ? (
        <TextField
          label={`${t.profileHandle} (@)`}
          maxLength={HANDLE_MAX}
          value={ctx.firstRunHandle}
          error={ctx.firstRunHandleError || null}
          help={t.firstRunHandleHint}
          autoCapitalize="none"
          onChange={ctx.changeFirstRunHandle}
          onBlur={ctx.tidyFirstRunHandle}
        />
      ) : null}
      {ctx.firstRunAvatarUrl ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
          <Avatar uri={ctx.firstRunAvatarUrl} name={t.firstRunAvatarUse} size={AVATAR_SIZE} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={[type.body, { fontWeight: "600", color: colors.textPrimary }]}>{t.firstRunAvatarUse}</Text>
            <DialogText note>{t.firstRunAvatarNotice}</DialogText>
          </View>
          <Switch checked={ctx.signInAvatarAccepted} label={t.firstRunAvatarUse} onChange={ctx.setSignInAvatarAccepted} />
        </View>
      ) : null}
      {guest ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space[3] }}>
          <Text style={[type.body, { flex: 1, fontWeight: "600", color: colors.textPrimary }]}>{AGE_CONFIRM[language]}</Text>
          <Switch checked={ageConfirmed} label={AGE_CONFIRM[language]} onChange={setAgeConfirmed} />
        </View>
      )}
    </Dialog>
  );
}
