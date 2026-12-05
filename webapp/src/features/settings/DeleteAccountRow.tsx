import { useState } from "react";

import { handleConfirms } from "@shared/features/map/settings/deleteConfirm";
import { SETTINGS_COPY } from "@shared/i18n/settingsCopy";
import { profileHandleFor } from "@shared/lib/text";

import { TextField } from "../../ui/controls";
import { Dialog } from "../../ui/Dialog";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { SettingsGroup, SettingsLinkRow } from "./SettingsRows";

// Account deletion stays two taps from Settings (store rules ask for an easy
// way), and the dialog asks for the handle typed out, so it never happens by
// a stray tap. Only the deletion itself is shared with the app.
export function DeleteAccountRow({ ctx }: { ctx: MapCtx }) {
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
      <SettingsLinkRow title={t.deleteAccountData} danger chevron={false} onClick={() => setOpen(true)} />
      {open ? (
        <Dialog
          title={copy.deleteTitle}
          onClose={close}
          secondary={{ label: t.cancel, onClick: close }}
          primary={{
            label: copy.deleteConfirm,
            danger: true,
            disabled: !matches,
            loading: deleting,
            onClick: () => void confirm(),
          }}
        >
          <p className="dialog-note">{t.deleteConfirmBody}</p>
          <TextField
            label={copy.deleteTypeLabel}
            value={typed}
            onChange={setTyped}
            placeholder={handle}
            help={copy.deleteTypeHint(handle)}
            onSubmit={() => void confirm()}
          />
        </Dialog>
      ) : null}
    </SettingsGroup>
  );
}
