import React from "react";
import { Pressable, Text, View } from "react-native";

import type { AppLanguage } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { COMPOSER_PICTURE_COPY } from "../../i18n/composerPictureCopy";
import { Button } from "../../ui/controls/Button";
import { Icon } from "../../ui/controls/Icon";
import { IconButton } from "../../ui/controls/IconButton";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius, space } from "../../ui/tokens/webTokens";
import { ComposerPictureTile, tileState } from "./ComposerPictureTile";
import { PickedMediaPreview } from "./SpotMedia";
import type { ComposerPictures } from "./useComposerPictures";
import { mediaColors } from "../../ui/tokens/fixedColors";

// webapp composer.css: one 220 tall box holds one picture large, several as
// a grid of two rows, or the video. Adding, removing or moving a picture
// changes only what is inside the box, and the photo row above never moves.
const BOX_HEIGHT = 220;
const GRID_GAP = 6;
const SMALL = { fontSize: 11, lineHeight: 16, fontWeight: "500" } as const;
const DISABLED_OPACITY = 0.5;

export function ComposerMediaRow({
  language,
  onRetry,
  retryable,
  row,
  saving,
  t,
}: {
  language: AppLanguage;
  onRetry: () => void;
  retryable: boolean;
  row: ComposerPictures;
  saving: boolean;
  t: (typeof COPY)[AppLanguage];
}) {
  const { colors } = useUiTheme();
  const copy = COMPOSER_PICTURE_COPY[language];
  // What is being sent is already fixed, so the row waits for the answer.
  const locked = saving;
  const count = row.pictures.length;
  const columns = row.limit > 4 ? 3 : 2;
  const cells = count > 1 ? columns * 2 : count;
  const cell = (index: number) => {
    const asset = row.pictures[index];
    if (asset) {
      return (
        <ComposerPictureTile
          key={asset.uri}
          asset={asset}
          count={count}
          grid={count > 1}
          index={index}
          language={language}
          locked={locked}
          progress={row.progress?.[index] ?? 0}
          state={tileState(index, row.progress, saving, row.refusedIndex, retryable)}
          onMove={(step) => row.move(index, step)}
          onRemove={() => row.remove(index)}
          onRetry={onRetry}
        />
      );
    }
    if (index === count && !row.full) {
      return (
        <Pressable
          key={`add-${index}`}
          accessibilityRole="button"
          accessibilityLabel={copy.addPicture}
          accessibilityState={{ disabled: locked }}
          disabled={locked}
          onPress={() => void row.choose()}
          style={({ pressed }) => ({
            opacity: locked ? DISABLED_OPACITY : 1,
            flex: 1,
            borderRadius: radius.md,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: colors.borderStrong,
            backgroundColor: pressed ? colors.surfaceHover : "transparent",
            alignItems: "center",
            justifyContent: "center",
            gap: space[1],
          })}
        >
          <Icon name="image-plus-outline" size={22} color={colors.textSecondary} />
          <Text style={[SMALL, { color: colors.textSecondary }]}>{copy.addPicture}</Text>
        </Pressable>
      );
    }
    return (
      <View
        key={`empty-${index}`}
        style={{ flex: 1, borderRadius: radius.md, borderWidth: 1, borderStyle: "dashed", borderColor: colors.border, opacity: 0.5 }}
      />
    );
  };
  const rows = count > 1 ? [0, 1].map((line) => Array.from({ length: columns }, (_, column) => line * columns + column)) : [];
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <Button size="compact" icon="image-multiple-outline" label={t.chooseMedia} disabled={locked || row.full} onPress={() => void row.choose()} />
        <IconButton icon="camera-outline" tone="primary" disabled={locked || row.full} label={copy.takePhoto} onPress={() => void row.takePhoto()} />
      </View>
      {row.video ? (
        <View>
          <PickedMediaPreview
            asset={row.video}
            language={language}
            style={{ width: "100%", height: BOX_HEIGHT, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: mediaColors.backdrop }}
          />
          <View style={{ position: "absolute", top: 8, right: 8, borderRadius: 22, backgroundColor: colors.surface }}>
            <IconButton icon="close" label={t.removeMedia} disabled={locked} onPress={row.removeVideo} />
          </View>
        </View>
      ) : count > 1 ? (
        <View style={{ height: BOX_HEIGHT, gap: GRID_GAP }}>
          {rows.map((line) => (
            <View key={line[0]} style={{ flex: 1, flexDirection: "row", gap: GRID_GAP }}>
              {line.map((index) => (index < cells ? cell(index) : null))}
            </View>
          ))}
        </View>
      ) : count === 1 ? (
        <View style={{ height: BOX_HEIGHT }}>{cell(0)}</View>
      ) : null}
    </>
  );
}
