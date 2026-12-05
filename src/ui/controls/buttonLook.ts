import { withAlpha } from "../theme/themeName";
import type { ColorRoles } from "../tokens/webTokens";

// webapp/src/styles/controls.css, one function per state so the look is
// testable without rendering.
export type ButtonMode = "contained" | "tonal" | "outlined" | "text";
export type ButtonSize = "regular" | "compact" | "pill";

export type ButtonLook = {
  background: string;
  text: string;
  border: string | null;
  pressedLayer: string;
};

export const BUTTON_SIZES: Record<ButtonSize, { minHeight: number; paddingHorizontal: number }> = {
  regular: { minHeight: 40, paddingHorizontal: 16 },
  compact: { minHeight: 36, paddingHorizontal: 12 },
  pill: { minHeight: 36, paddingHorizontal: 16 },
};

const HOVER_LAYER_ALPHA = 0.08;

export function buttonLook(
  colors: ColorRoles,
  { mode, danger = false, disabled = false, loading = false }: {
    mode: ButtonMode;
    danger?: boolean;
    disabled?: boolean;
    loading?: boolean;
  },
): ButtonLook {
  // A working filled button keeps its look while its spinner runs.
  const quiet = disabled && !(loading && mode === "contained");
  const filled = mode === "contained" || mode === "tonal";
  if (quiet) {
    return {
      background: filled ? colors.surfaceHover : "transparent",
      text: colors.textTertiary,
      border: mode === "outlined" ? colors.border : null,
      pressedLayer: "transparent",
    };
  }
  if (mode === "contained") {
    if (danger) {
      return {
        background: colors.danger,
        text: colors.canvas,
        border: null,
        pressedLayer: withAlpha(colors.canvas, HOVER_LAYER_ALPHA),
      };
    }
    return {
      background: colors.actionPrimary,
      text: colors.onActionPrimary,
      border: null,
      pressedLayer: colors.actionPrimaryPressed,
    };
  }
  const text = danger ? colors.danger : mode === "text" ? colors.accent : colors.textPrimary;
  return {
    background: mode === "tonal" ? colors.surfaceHover : "transparent",
    text,
    border: mode === "outlined" ? (danger ? colors.danger : colors.borderStrong) : null,
    pressedLayer: withAlpha(text, HOVER_LAYER_ALPHA),
  };
}

// Extra hit area around a control drawn smaller than the phone's target, so
// the target grows without changing the layout.
export const hitSlopFor = (width: number, height: number, target: number) => {
  const x = Math.max(0, Math.ceil((target - width) / 2));
  const y = Math.max(0, Math.ceil((target - height) / 2));
  return { top: y, bottom: y, left: x, right: x };
};
