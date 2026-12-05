import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import type { AppLanguage } from "../../app/types";
import { mediaUrlFor } from "../../lib/media";
import { sanitizeProfileHandleInput } from "../../lib/text";
import { Button } from "../../ui/controls/Button";
import { Icon } from "../../ui/controls/Icon";
import { Spinner } from "../../ui/controls/Spinner";
import { TextField } from "../../ui/controls/TextField";
import { ImeKeyboardAvoidingView } from "../../ui/ImeKeyboardAvoidingView";
import { Avatar } from "../../ui/lists/Avatar";
import { Sheet, SheetHeader } from "../../ui/overlays/Sheet";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { mapColors, space, type } from "../../ui/tokens/webTokens";
import type { AppCopy } from "../map/view/viewTypes";
import { ProfileCover } from "./ProfileHeader";

export type EditProfileContext = {
  bottomUiInset: number;
  chooseProfileAvatar: () => Promise<string | null>;
  chooseProfileCover: () => Promise<string | null>;
  closeProfileEditor: () => void;
  displayedProfileCover: string | null | undefined;
  effectiveUserAvatar: string | null | undefined;
  language: AppLanguage;
  profileAvatarUrl: string | null;
  profileBio: string;
  profileCoverUrl: string | null;
  profileDisplayName: string;
  profileEditorOpen: boolean;
  profileHandle: string;
  profileStatus: string;
  removeProfileAvatar: () => Promise<string | null>;
  saveProfile: () => Promise<string | null>;
  savingProfile: boolean;
  setProfileBio: (value: string) => void;
  setProfileDisplayName: (value: string) => void;
  setProfileHandle: (value: string) => void;
  setProfileStatus: (value: string) => void;
  t: AppCopy;
  topUiInset: number;
};

// webapp styles/profile.css: a 174px cover box, the 84px avatar in a 6px
// canvas ring 42px over it, "Usuń zdjęcie" beside it 52px down.
export const EDIT_COVER_HEIGHT = 174;
const AVATAR = 84;
const RING_PADDING = 6;
const AVATAR_OVERLAP = 42;
const ACTIONS_TOP = 52;
const EDGE = 18;
const SAVE_MIN_WIDTH = 120;
const LIMITS = { name: 64, handle: 20, status: 80, bio: 240 } as const;

// profile.css .edit-photo-badge: a round 44px camera button in the map
// labels' glass, on the picture it changes.
const BADGE = 44;

function PhotoBadge({
  label,
  iconSize,
  disabled,
  loading,
  onPress,
  style,
}: {
  label: string;
  iconSize: number;
  disabled: boolean;
  loading: boolean;
  onPress: () => void;
  style: { top?: number; right?: number; bottom?: number };
}) {
  const { dark } = useUiTheme();
  const glass = dark
    ? { background: mapColors.mapLabel, icon: mapColors.onMapLabel, line: mapColors.mapLabelLine }
    : { background: mapColors.mapLabelLight, icon: mapColors.onMapLabelLight, line: mapColors.mapLabelLineLight };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => ({
        position: "absolute",
        ...style,
        width: BADGE,
        height: BADGE,
        borderRadius: BADGE / 2,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: glass.line,
        backgroundColor: glass.background,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      {loading ? <Spinner size={20} color={glass.icon} /> : <Icon name="camera-outline" size={iconSize} color={glass.icon} />}
    </Pressable>
  );
}

function Counter({ current, max }: { current: number; max: number }) {
  const { colors } = useUiTheme();
  return (
    <Text style={[type.label, { alignSelf: "flex-end", marginTop: -space[1], color: colors.textTertiary }]}>
      {current}/{max}
    </Text>
  );
}

export function EditProfileSheet({ ctx }: { ctx: EditProfileContext }) {
  if (!ctx.profileEditorOpen) return null;
  return <EditProfileForm ctx={ctx} />;
}

// webapp EditProfileSheet: the cover and the picture, each with its camera
// button, the name, @handle, status and bio with their limits,
// and "Zapisz profil" with the error over it. A picture is picked from the
// gallery or the camera and framed on the picker's crop screen; while it
// uploads its button spins and the others wait.
function EditProfileForm({ ctx }: { ctx: EditProfileContext }) {
  const { colors } = useUiTheme();
  const { t, savingProfile } = ctx;
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState<"avatar" | "cover" | "remove" | "save" | null>(null);
  useEffect(() => {
    if (!savingProfile) setBusy(null);
  }, [savingProfile]);

  const coverUrl = mediaUrlFor(ctx.profileCoverUrl ?? ctx.displayedProfileCover) ?? null;
  const displayName = ctx.profileDisplayName.trim() || t.profile;
  const run = (action: typeof busy, task: () => Promise<string | null>) => {
    setSaveError("");
    setBusy(action);
    void task().then((error) => setSaveError(error ?? ""));
  };

  return (
    <Sheet label={t.editProfile} modal>
      <View style={{ flex: 1, paddingTop: ctx.topUiInset }}>
        <SheetHeader nav={{ kind: "close", language: ctx.language, disabled: savingProfile, onPress: ctx.closeProfileEditor }} title={t.editProfile} />
        <ImeKeyboardAvoidingView behavior="height" style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space[4] }}>
            {/* Each picture changes where it is: a camera button on the cover
                and one on the picture; removing the picture is the quiet text
                beside it. */}
            <View>
              <ProfileCover uri={coverUrl} height={EDIT_COVER_HEIGHT} label={t.changeCover} />
              <PhotoBadge
                label={t.changeCover}
                iconSize={22}
                disabled={savingProfile}
                loading={savingProfile && busy === "cover"}
                onPress={() => run("cover", ctx.chooseProfileCover)}
                style={{ top: space[3], right: space[3] }}
              />
            </View>
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: space[4], marginTop: -AVATAR_OVERLAP, paddingHorizontal: EDGE }}>
              <View style={{ padding: RING_PADDING, borderRadius: AVATAR / 2 + RING_PADDING, backgroundColor: colors.canvas }}>
                <Avatar uri={mediaUrlFor(ctx.profileAvatarUrl ?? ctx.effectiveUserAvatar)} name={displayName} size={AVATAR} />
                <PhotoBadge
                  label={t.changeAvatar}
                  iconSize={20}
                  disabled={savingProfile}
                  loading={savingProfile && (busy === "avatar" || busy === "remove")}
                  onPress={() => run("avatar", ctx.chooseProfileAvatar)}
                  style={{ right: -4, bottom: -4 }}
                />
              </View>
              {ctx.profileAvatarUrl ? (
                <View style={{ flex: 1, minWidth: 0, alignSelf: "flex-start", marginTop: ACTIONS_TOP, flexDirection: "row", flexWrap: "wrap", alignItems: "center" }}>
                  <Button size="compact" label={t.removeAvatar} disabled={savingProfile} onPress={() => run("remove", ctx.removeProfileAvatar)} />
                </View>
              ) : null}
            </View>
            <View style={{ gap: space[2], padding: EDGE }}>
              <TextField label={t.displayName} maxLength={LIMITS.name} value={ctx.profileDisplayName} onChange={ctx.setProfileDisplayName} />
              <Counter current={ctx.profileDisplayName.length} max={LIMITS.name} />
              <TextField
                label={`${t.profileHandle} (@)`}
                maxLength={LIMITS.handle}
                value={ctx.profileHandle}
                help={t.profileHandleHint}
                autoCapitalize="none"
                onChange={(value) => {
                  setSaveError("");
                  ctx.setProfileHandle(value.replace(/^@+/, "").toLowerCase());
                }}
                onBlur={() => ctx.setProfileHandle(sanitizeProfileHandleInput(ctx.profileHandle))}
              />
              <TextField
                label={t.profileStatus}
                maxLength={LIMITS.status}
                placeholder={t.profileStatusPlaceholder}
                value={ctx.profileStatus}
                onChange={ctx.setProfileStatus}
              />
              <Counter current={ctx.profileStatus.length} max={LIMITS.status} />
              <TextField label={t.profileDescription} maxLength={LIMITS.bio} multiline value={ctx.profileBio} onChange={ctx.setProfileBio} />
              <Counter current={ctx.profileBio.length} max={LIMITS.bio} />
            </View>
          </ScrollView>
          <View style={{ gap: space[2], paddingHorizontal: space[4], paddingTop: space[3], paddingBottom: ctx.bottomUiInset + space[3], borderTopWidth: 1, borderTopColor: colors.border }}>
            {saveError ? (
              <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={[type.body, { color: colors.danger }]}>
                {saveError}
              </Text>
            ) : null}
            <Button
              mode="contained"
              label={t.saveProfile}
              loading={savingProfile && busy === "save"}
              disabled={savingProfile || !ctx.profileDisplayName.trim()}
              onPress={() => run("save", ctx.saveProfile)}
              style={{ alignSelf: "flex-end", minWidth: SAVE_MIN_WIDTH }}
            />
          </View>
        </ImeKeyboardAvoidingView>
      </View>
    </Sheet>
  );
}
