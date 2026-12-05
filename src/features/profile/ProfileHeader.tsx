import { Image } from "expo-image";
import React, { useRef, useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";

import type { AppLanguage, UserProfile } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { PROFILE_PHOTO_COPY } from "../../i18n/profilePhotoCopy";
import { cachedMediaSource } from "../../lib/mediaUrl";
import { Button } from "../../ui/controls/Button";
import { IconButton } from "../../ui/controls/IconButton";
import { Avatar } from "../../ui/lists/Avatar";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { space, type } from "../../ui/tokens/webTokens";
import { FollowButton } from "./FollowButton";

// Opens the full size picture in the photo viewer.
export type OpenProfilePhoto = (photo: { uri: string; alt: string }) => void;

// webapp styles/profile.css: a 3:1 cover, the 96px avatar ring overlapping it
// by 48px, the actions 56px down beside it. Without a cover photo there is no
// cover box: the 72px picture starts 16px under the panel header with the
// actions beside it. The message button and the follow pill share 40px.
const COVER_ASPECT = 3;
const RING = 96;
const RING_PADDING = 4;
const AVATAR = 88;
const NO_COVER_AVATAR = 72;
const OVERLAP = 48;
const ACTIONS_TOP = 56;
const ACTION_HEIGHT = 40;
const WASH_OPACITY = 0.14;

// The cover box: a quiet accent wash over the raised surface under the photo,
// so a photo that arrives late loads into a box that is already there.
export function ProfileCover({ uri, height, onOpen, label }: { uri: string | null; height: number; onOpen?: () => void; label: string }) {
  const { colors } = useUiTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const shown = uri && uri !== failed ? uri : null;
  const picture = shown ? (
    <Image source={cachedMediaSource(shown) ?? { uri: shown }} contentFit="cover" transition={0} onError={() => setFailed(shown)} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
  ) : null;
  return (
    <View style={{ height, overflow: "hidden", backgroundColor: colors.surfaceRaised, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.accent, opacity: WASH_OPACITY }} />
      {picture && onOpen ? (
        <Pressable accessibilityRole="imagebutton" accessibilityLabel={label} onPress={onOpen} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
          {picture}
        </Pressable>
      ) : (
        picture
      )}
    </View>
  );
}

export type ProfileHeaderProps = {
  profile: UserProfile;
  copy: (typeof COPY)[AppLanguage];
  language: AppLanguage;
  name: string;
  handle: string;
  status: string;
  bio: string;
  avatarPicture: string | null;
  avatarFull: string | null;
  coverPicture: string | null;
  coverFull: string | null;
  readOnlyGuest: boolean;
  // The message button, while private messages are on.
  message: { label: string; onPress: () => void } | null;
  onEdit: () => void;
  onFollow: () => void;
  onOpenPhoto?: OpenProfilePhoto;
  // Where the name ends in the scroll content, so the panel header can take
  // the name over once it has scrolled away.
  onNameBottom?: (y: number) => void;
};

// webapp ProfileSheet's header: the cover, the avatar in a canvas ring, the
// actions (message and follow, or "Edytuj profil" on your own), the name,
// @handle, status and bio.
export function ProfileHeader(props: ProfileHeaderProps) {
  const { colors } = useUiTheme();
  const { width } = useWindowDimensions();
  const { profile, copy, name, onOpenPhoto, onNameBottom } = props;
  const photoCopy = PROFILE_PHOTO_COPY[props.language];
  const avatarFull = props.avatarFull;
  const coverFull = props.coverFull;
  const hasCover = !!(props.coverPicture || profile.coverUrl);
  const blockTop = useRef(0);
  const avatar = <Avatar uri={props.avatarPicture} name={name} size={hasCover ? AVATAR : NO_COVER_AVATAR} />;
  const ring = hasCover
    ? ({ width: RING, height: RING, borderRadius: RING / 2, padding: RING_PADDING, alignItems: "center", justifyContent: "center", backgroundColor: colors.canvas } as const)
    : ({ width: NO_COVER_AVATAR, height: NO_COVER_AVATAR, borderRadius: NO_COVER_AVATAR / 2 } as const);
  const actionsTop = hasCover ? ACTIONS_TOP : 0;
  return (
    <>
      {hasCover ? (
        <ProfileCover
          uri={props.coverPicture}
          height={Math.round(width / COVER_ASPECT)}
          label={photoCopy.cover}
          onOpen={coverFull && onOpenPhoto ? () => onOpenPhoto({ uri: coverFull, alt: photoCopy.cover }) : undefined}
        />
      ) : null}
      <View
        onLayout={(event) => {
          blockTop.current = event.nativeEvent.layout.y;
        }}
        style={{ marginTop: hasCover ? -OVERLAP : space[4], paddingHorizontal: space[4], paddingBottom: space[3] }}
      >
        <View style={{ flexDirection: "row", alignItems: hasCover ? "flex-start" : "center", justifyContent: "space-between", gap: space[2], minHeight: hasCover ? RING : NO_COVER_AVATAR }}>
          {avatarFull && onOpenPhoto ? (
            <Pressable accessibilityRole="imagebutton" accessibilityLabel={photoCopy.avatar} onPress={() => onOpenPhoto({ uri: avatarFull, alt: name })} style={ring}>
              {avatar}
            </Pressable>
          ) : (
            <View style={ring}>{avatar}</View>
          )}
          {profile.mine ? (
            !props.readOnlyGuest ? (
              <View style={{ marginTop: actionsTop }}>
                <Button mode="outlined" size="pill" label={copy.editProfile} onPress={props.onEdit} />
              </View>
            ) : null
          ) : (
            <View style={{ marginTop: actionsTop, flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: space[2], flexShrink: 1 }}>
              {props.message && !profile.isBlocked ? (
                <IconButton
                  icon="email-outline"
                  label={props.message.label}
                  onPress={props.message.onPress}
                  style={{ width: ACTION_HEIGHT, height: ACTION_HEIGHT, borderWidth: 1, borderColor: colors.borderStrong }}
                />
              ) : null}
              <FollowButton person={profile} copy={copy} onToggle={props.onFollow} style={{ minHeight: ACTION_HEIGHT, height: ACTION_HEIGHT }} />
            </View>
          )}
        </View>
        <Text
          onLayout={(event) => {
            const { y, height } = event.nativeEvent.layout;
            onNameBottom?.(blockTop.current + y + height);
          }}
          style={[type.title, { marginTop: space[2], color: colors.textPrimary }]}
        >
          {name}
        </Text>
        <Text style={[type.body, { color: colors.textSecondary }]}>{props.handle}</Text>
        {props.status ? <Text style={[type.body, { marginTop: space[2], color: colors.textSecondary }]}>{props.status}</Text> : null}
        {props.bio ? <Text selectable style={[type.body, { marginTop: space[3], color: colors.textPrimary }]}>{props.bio}</Text> : null}
      </View>
    </>
  );
}
