import React, { useContext } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

import { Button } from "../../ui/controls/Button";
import { withAlpha } from "../../ui/theme/themeName";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius, space, type } from "../../ui/tokens/webTokens";
import { ComposerFooterShift } from "./composerFooterShift";
import type { SpotComposerError } from "./useSpotDraft";

// webapp composer.css .md-button.composer-submit, .composer-feedback (12% of
// the danger colour over the surface) and .composer-submit-reason
// (md-body-small, at most two lines, at the end beside the button).
const SUBMIT = { minWidth: 140, minHeight: 44, paddingHorizontal: 22 } as const;
const FEEDBACK_TINT = 0.12;
const REASON = { fontSize: 12, lineHeight: 16 } as const;

export type ComposerFooterProps = {
  bottomInset: number;
  /** Publish refuses it: the reason sits beside the disabled button. */
  disabledReason: string | null;
  disabled: boolean;
  error: SpotComposerError | null;
  label: string;
  onDelete: (() => void) | null;
  onRetry: () => void;
  onSubmit: () => void;
  retryLabel: string;
  deleteLabel: string;
  saving: boolean;
};

// The primary button pinned under the form, with a general problem above it
// and, while Publish cannot work yet, why beside it, so the button never
// looks ready when it only answers with an error.
export function ComposerFooter({
  bottomInset,
  deleteLabel,
  disabled,
  disabledReason,
  error,
  label,
  onDelete,
  onRetry,
  onSubmit,
  retryLabel,
  saving,
}: ComposerFooterProps) {
  const { colors } = useUiTheme();
  const shift = useContext(ComposerFooterShift);
  const pinned = useAnimatedStyle(() => ({ transform: [{ translateY: shift.value }] }));
  return (
    <Animated.View
      style={[{
        backgroundColor: colors.canvas,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        paddingTop: 10,
        paddingHorizontal: space[4],
        paddingBottom: 10 + bottomInset,
      }, pinned]}
    >
      {error ? (
        <View
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: space[2],
            marginBottom: 10,
            paddingVertical: 10,
            paddingHorizontal: space[3],
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.danger,
            backgroundColor: colors.surface,
            overflow: "hidden",
          }}
        >
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(colors.danger, FEEDBACK_TINT) }]} />
          <Text style={[type.body, { flex: 1, color: colors.textPrimary }]}>{error.message}</Text>
          {error.retryable ? <Button size="compact" label={retryLabel} onPress={onRetry} /> : null}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        {onDelete ? <Button danger icon="delete-outline" label={deleteLabel} disabled={saving} onPress={onDelete} /> : null}
        {disabledReason ? (
          <Text numberOfLines={2} style={[REASON, { flex: 1, minWidth: 0, textAlign: "right", color: colors.textSecondary }]}>
            {disabledReason}
          </Text>
        ) : null}
        <Button
          mode="contained"
          loading={saving}
          disabled={disabled}
          accessibilityHint={disabledReason ?? undefined}
          label={label}
          onPress={onSubmit}
          style={{ marginLeft: "auto", minWidth: SUBMIT.minWidth, minHeight: SUBMIT.minHeight, paddingHorizontal: SUBMIT.paddingHorizontal }}
        />
      </View>
    </Animated.View>
  );
}
