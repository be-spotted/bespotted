import { useEffect, useState } from "react";
import { mdiCameraOutline } from "@mdi/js";

import { sanitizeProfileHandleInput } from "@shared/lib/text";

import { ProfileAvatar } from "../../ui/Avatar";
import { Button, IconButton, TextField } from "../../ui/controls";
import { Sheet, SheetHeader } from "../../ui/Sheet";
import { mediaUrlFor } from "../../lib/media";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { ImageCropDialog } from "./ImageCropDialog";

const Counter = ({ current, max }: { current: number; max: number }) => (
  <span className="md-label-small muted edit-counter">
    {current}/{max}
  </span>
);

export function EditProfileSheet({ ctx }: { ctx: MapCtx }) {
  const { t } = ctx;
  const [saveError, setSaveError] = useState("");
  useEffect(() => {
    if (ctx.profileEditorOpen) setSaveError("");
  }, [ctx.profileEditorOpen]);
  if (!ctx.profileEditorOpen) return null;
  const coverUrl = mediaUrlFor(ctx.profileCoverUrl ?? ctx.displayedProfileCover);
  const displayName = ctx.profileDisplayName.trim() || t.profile;
  const save = () => {
    setSaveError("");
    void ctx.saveProfile().then((error) => {
      if (error) setSaveError(error);
    });
  };
  return (
    <Sheet label={t.editProfile}>
      <SheetHeader
        nav={{ kind: "close", language: ctx.language, disabled: ctx.savingProfile, onClick: ctx.closeProfileEditor }}
        title={t.editProfile}
      />
      <div className="sheet-scroll">
        {/* Each picture changes where it is: a camera button on the cover and
            one on the picture; removing the picture is the quiet text below. */}
        <div className="edit-cover">
          {coverUrl ? <img src={coverUrl} alt="" className="profile-cover-image" /> : null}
          <IconButton
            icon={mdiCameraOutline}
            size={22}
            className="edit-photo-badge edit-cover-badge"
            label={t.changeCover}
            disabled={ctx.savingProfile}
            onClick={() => void ctx.chooseProfileCover().then((error) => setSaveError(error ?? ""))}
          />
        </div>
        <div className="edit-avatar-block">
          <span className="profile-avatar-ring large edit-avatar">
            <ProfileAvatar
              avatarUri={mediaUrlFor(ctx.profileAvatarUrl ?? ctx.effectiveUserAvatar)}
              name={displayName}
              size={84}
            />
            <IconButton
              icon={mdiCameraOutline}
              size={20}
              className="edit-photo-badge edit-avatar-badge"
              label={t.changeAvatar}
              loading={ctx.savingProfile}
              disabled={ctx.savingProfile}
              onClick={() => void ctx.chooseProfileAvatar().then((error) => setSaveError(error ?? ""))}
            />
          </span>
          {ctx.profileAvatarUrl ? (
            <div className="edit-avatar-actions">
              <Button
                compact
                disabled={ctx.savingProfile}
                onClick={() => void ctx.removeProfileAvatar().then((error) => setSaveError(error ?? ""))}
              >
                {t.removeAvatar}
              </Button>
            </div>
          ) : null}
        </div>
        <form
          className="edit-fields"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <TextField
            label={t.displayName}
            maxLength={64}
            value={ctx.profileDisplayName}
            onChange={ctx.setProfileDisplayName}
          />
          <Counter current={ctx.profileDisplayName.length} max={64} />
          <TextField
            label={`${t.profileHandle} (@)`}
            maxLength={20}
            value={ctx.profileHandle}
            help={t.profileHandleHint}
            onChange={(value) => {
              setSaveError("");
              ctx.setProfileHandle(value.replace(/^@+/, "").toLowerCase());
            }}
            onBlur={() => ctx.setProfileHandle(sanitizeProfileHandleInput(ctx.profileHandle))}
          />
          <TextField
            label={t.profileStatus}
            maxLength={80}
            placeholder={t.profileStatusPlaceholder}
            value={ctx.profileStatus}
            onChange={ctx.setProfileStatus}
          />
          <Counter current={ctx.profileStatus.length} max={80} />
          <TextField
            label={t.profileDescription}
            maxLength={240}
            multiline
            value={ctx.profileBio}
            onChange={ctx.setProfileBio}
          />
          <Counter current={ctx.profileBio.length} max={240} />
          <button type="submit" hidden />
        </form>
      </div>
      <div className="sheet-footer">
        {saveError ? (
          <p className="inline-error" role="alert">
            {saveError}
          </p>
        ) : null}
        <Button
          mode="contained"
          className="edit-save"
          loading={ctx.savingProfile}
          disabled={ctx.savingProfile || !ctx.profileDisplayName.trim()}
          onClick={save}
        >
          {t.saveProfile}
        </Button>
      </div>
      {ctx.profileCropRequest ? (
        <ImageCropDialog request={ctx.profileCropRequest} language={ctx.language} />
      ) : null}
    </Sheet>
  );
}
