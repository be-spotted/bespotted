import { useState } from "react";

import { signOutAndForget } from "@shared/features/map/account/accountCaches";
import { AGE_CONFIRM } from "@shared/i18n/legalCopy";
import { SETTINGS_COPY } from "@shared/i18n/settingsCopy";

import { ProfileAvatar } from "../../ui/Avatar";
import { Dialog } from "../../ui/Dialog";
import { Switch, TextField } from "../../ui/controls";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { LegalLinks } from "./LegalLinks";

// The rules an account accepts after signing in. The age is confirmed on its
// own, because the Terms promise an age confirmation and the server stores it.
export function LegalSheet({ ctx }: { ctx: MapCtx }) {
  const { t } = ctx;
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  if (!ctx.legalOpen && !ctx.legalGateOpen) return null;
  const close = () => {
    ctx.setLegalOpen(false);
    ctx.setLegalGateOpen(false);
  };
  // Opened from Settings by an account that already accepted, or by a guest:
  // the same text to read, with when it was accepted and one way out, no
  // switch to set. A guest is never asked to sign in from here.
  const guest = ctx.readOnlyGuest;
  const acceptedAt = guest ? ctx.guestLegalAcceptedAt : ctx.legalAcceptedAt;
  const reading = guest || (!ctx.legalGateOpen && !!acceptedAt);
  // Rules are accepted or the account is not used: leaving the step signs out.
  const decline = () => {
    close();
    void signOutAndForget(ctx.clerk, ctx.currentUserId).catch(() => undefined);
  };
  return (
    <Dialog
      title={t.legalTitle}
      className="legal-dialog"
      onClose={reading ? close : decline}
      secondary={reading ? undefined : { label: t.legalDecline, onClick: decline }}
      primary={reading ? { label: SETTINGS_COPY[ctx.language].close, onClick: close } : {
        label: t.legalAccept,
        disabled: !ageConfirmed,
        onClick: () => void ctx.acceptLegal(ageConfirmed),
      }}
    >
      {[t.legalAge, t.legalTerms, t.legalPrivacy, t.legalRights, t.legalContact].map((line) => (
        <p key={line} className="dialog-text">
          {line}
        </p>
      ))}
      <LegalLinks language={ctx.language} documents={["terms", "privacy", "childSafety"]} />
      {reading && acceptedAt ? (
        <p className="dialog-note">
          {t.legalStatusAccepted} · {ctx.formatDetailTimestamp(acceptedAt)}
        </p>
      ) : null}
      {ctx.firstRunHandleOpen ? (
        <TextField
          label={`${t.profileHandle} (@)`}
          maxLength={20}
          value={ctx.firstRunHandle}
          error={ctx.firstRunHandleError || null}
          help={t.firstRunHandleHint}
          onChange={ctx.changeFirstRunHandle}
          onBlur={ctx.tidyFirstRunHandle}
        />
      ) : null}
      {ctx.firstRunAvatarUrl ? (
        <div className="dialog-row">
          <ProfileAvatar avatarUri={ctx.firstRunAvatarUrl} name={t.firstRunAvatarUse} size={40} />
          <div className="dialog-row-text">
            <span className="dialog-row-title">{t.firstRunAvatarUse}</span>
            <span className="dialog-note">{t.firstRunAvatarNotice}</span>
          </div>
          <Switch checked={ctx.signInAvatarAccepted} label={t.firstRunAvatarUse} onChange={ctx.setSignInAvatarAccepted} />
        </div>
      ) : null}
      {reading ? null : (
        <div className="dialog-row">
          <span className="dialog-row-title">{AGE_CONFIRM[ctx.language]}</span>
          <Switch checked={ageConfirmed} label={AGE_CONFIRM[ctx.language]} onChange={setAgeConfirmed} />
        </div>
      )}
    </Dialog>
  );
}
