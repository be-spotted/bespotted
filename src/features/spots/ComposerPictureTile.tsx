import { Image } from "expo-image";
import React from "react";
import { Pressable, Text, View } from "react-native";

import type { AppLanguage, PickedMediaAsset } from "../../app/types";
import { COMPOSER_PICTURE_COPY } from "../../i18n/composerPictureCopy";
import { Icon, type IconName } from "../../ui/controls/Icon";
import { Spinner } from "../../ui/controls/Spinner";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius } from "../../ui/tokens/webTokens";
import { mediaColors } from "../../ui/tokens/fixedColors";

export type TileState = "idle" | "sending" | "checking" | "refused" | "unsent";

// webapp composer.css .composer-picture: controls over the photo are always
// white on a 62% black disc, whatever the theme, so they read on any picture.
const ON_PHOTO = mediaColors.onMedia;
const PHOTO_SHADE = mediaColors.photoShade;
const STATUS_SHADE = mediaColors.statusShade;
const PROGRESS_TRACK = mediaColors.progressTrack;
const DISC = 32;
const DISC_HIT = 8;
const SMALL = { fontSize: 11, lineHeight: 16, fontWeight: "500" } as const;
const DISABLED_OPACITY = 0.5;

export const tileState = (
  index: number,
  progress: number[] | null,
  saving: boolean,
  refusedIndex: number | null,
  retryable: boolean,
): TileState => {
  if (refusedIndex === index) return "refused";
  const sent = progress?.[index];
  if (saving) return sent === undefined ? "idle" : sent < 1 ? "sending" : "checking";
  return retryable && sent !== undefined && sent < 1 ? "unsent" : "idle";
};

function Disc({
  icon,
  label,
  onPress,
  disabled = false,
  hidden = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  hidden?: boolean;
}) {
  if (hidden) return <View style={{ width: DISC, height: DISC }} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={DISC_HIT}
      onPress={onPress}
      style={{
        width: DISC,
        height: DISC,
        borderRadius: DISC / 2,
        backgroundColor: PHOTO_SHADE,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? DISABLED_OPACITY : 1,
      }}
    >
      <Icon name={icon} size={18} color={ON_PHOTO} />
    </Pressable>
  );
}

export function ComposerPictureTile({
  asset,
  count,
  grid,
  index,
  language,
  locked,
  onMove,
  onRemove,
  onRetry,
  progress,
  state,
}: {
  asset: PickedMediaAsset;
  count: number;
  grid: boolean;
  index: number;
  language: AppLanguage;
  locked: boolean;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
  onRetry: () => void;
  progress: number;
  state: TileState;
}) {
  const { colors } = useUiTheme();
  const copy = COMPOSER_PICTURE_COPY[language];
  const label = copy.picture(index + 1, count);
  return (
    <View
      accessibilityLabel={label}
      style={{
        flex: 1,
        overflow: "hidden",
        borderRadius: grid ? radius.md : radius.lg,
        borderWidth: state === "refused" ? 2 : 1,
        borderColor: state === "refused" ? colors.danger : colors.border,
        backgroundColor: mediaColors.backdrop,
      }}
    >
      <Image accessibilityLabel={label} source={{ uri: asset.uri }} contentFit="cover" style={{ width: "100%", height: "100%" }} />
      {count > 1 ? (
        <View style={{ position: "absolute", top: 6, left: 6, minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: radius.pill, backgroundColor: PHOTO_SHADE, alignItems: "center", justifyContent: "center" }}>
          <Text style={[SMALL, { color: ON_PHOTO }]}>{index + 1}</Text>
        </View>
      ) : null}
      <View style={{ position: "absolute", top: 4, right: 4 }}>
        <Disc icon="close" label={copy.remove} disabled={locked} onPress={onRemove} />
      </View>
      {count > 1 ? (
        <View pointerEvents="box-none" style={{ position: "absolute", left: 4, right: 4, bottom: 6, flexDirection: "row", justifyContent: "space-between" }}>
          <Disc icon="chevron-left" label={copy.moveEarlier} disabled={locked} hidden={index === 0} onPress={() => onMove(-1)} />
          <Disc icon="chevron-right" label={copy.moveLater} disabled={locked} hidden={index === count - 1} onPress={() => onMove(1)} />
        </View>
      ) : null}
      {state === "sending" ? (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
          style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, backgroundColor: PROGRESS_TRACK }}
        >
          <View style={{ height: "100%", width: "100%", backgroundColor: colors.accent, transformOrigin: "left", transform: [{ scaleX: progress }] }} />
        </View>
      ) : null}
      {state === "checking" ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 5, paddingHorizontal: 4, backgroundColor: STATUS_SHADE }}>
          <Spinner size={14} color={ON_PHOTO} />
          <Text style={[SMALL, { color: ON_PHOTO }]}>{copy.checking}</Text>
        </View>
      ) : null}
      {state === "refused" ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingVertical: 5, backgroundColor: colors.danger }}>
          <Text style={[SMALL, { color: ON_PHOTO }]}>{copy.refused}</Text>
        </View>
      ) : null}
      {state === "unsent" ? (
        <View style={{ position: "absolute", top: "50%", left: "50%", marginTop: -DISC / 2, marginLeft: -DISC / 2 }}>
          <Disc icon="refresh" label={copy.retry} onPress={onRetry} />
        </View>
      ) : null}
    </View>
  );
}
