import React, { useState } from "react";

import type { AppLanguage, UserProfile } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { SETTINGS_COPY } from "../../../i18n/settingsCopy";
import { profileHandleFor } from "../../../lib/text";
import { TextField } from "../../../ui/controls/TextField";
import { Dialog, DialogText } from "../../../ui/overlays/Dialog";
import { handleConfirms } from "./deleteConfirm";
import { SettingsGroup, SettingsLinkRow } from "./SettingsRows";

export type DeleteAccountRowContext = {
  // Clerk has answered: before it the identity cannot be deleted or signed out.
  clerk?: object | null;
  currentUserId: string;
  language: AppLanguage;
  performAccountDeletion: () => void | Promise<void>;
  profileHandle: string;
  t: (typeof COPY)[AppLanguage];
  userName: string;
  viewingProfile: UserProfile | null;
};

// webapp/src/features/settings/DeleteAccountRow.tsx: account deletion stays
// two taps from Settings (store rules ask for an easy way), and the dialog
// asks for the handle typed out, so it never happens by a stray tap.
export function DeleteAccountRow({ ctx }: { ctx: DeleteAccountRowContext }) {
  const { t } = ctx;
  const copy = SETTINGS_COPY[ctx.language];
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const handle = profileHandleFor({
    id: ctx.currentUserId || "demo-user",
    handle: ctx.profileHandle || ctx.viewingProfile?.handle,
    displayName: ctx.userName,
  });
  const matches = handleConfirms(typed, handle);
  const close = () => {
    if (deleting) return;
    setOpen(false);
    setTyped("");
  };
  const confirm = async () => {
    if (!matches || deleting) return;
    setDeleting(true);
    try {
      await ctx.performAccountDeletion();
    } finally {
      setDeleting(false);
      setOpen(false);
      setTyped("");
    }
  };
  return (
    <SettingsGroup>
      <SettingsLinkRow title={t.deleteAccountData} danger chevron={false} disabled={!ctx.clerk} onPress={() => setOpen(true)} />
      {open ? (
        <Dialog
          title={copy.deleteTitle}
          onClose={close}
          secondary={{ label: t.cancel, onPress: close }}
          primary={{
            label: copy.deleteConfirm,
            danger: true,
            disabled: !matches,
            loading: deleting,
            onPress: () => void confirm(),
          }}
        >
          <DialogText note>{t.deleteConfirmBody}</DialogText>
          <TextField
            label={copy.deleteTypeLabel}
            value={typed}
            onChange={setTyped}
            placeholder={handle}
            help={copy.deleteTypeHint(handle)}
            autoCapitalize="none"
            onSubmit={() => void confirm()}
          />
        </Dialog>
      ) : null}
    </SettingsGroup>
  );
}
