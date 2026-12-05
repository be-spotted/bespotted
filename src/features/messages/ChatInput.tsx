import React, { useLayoutEffect, useRef, useState } from "react";
import { TextInput } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";

import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius } from "../../ui/tokens/webTokens";
import { MESSAGE_MAX_LENGTH } from "./messageLogic";

// webapp/src/styles/controls.css .md-text-input with the reply field's
// limits: no visible label (the placeholder names it, as on the web), grows
// with the text up to 160px, then scrolls inside. On a phone Enter starts a
// new line and only Send sends, as on the web's phone view.
const FIELD = { minHeight: 44, maxHeight: 160, paddingVertical: 10, paddingHorizontal: 14 } as const;
const INPUT = { fontSize: 16, lineHeight: 24 } as const;
const FOCUS_RING = 1;

export function ChatInput({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const { colors } = useUiTheme();
  const [focused, setFocused] = useState(false);
  const focusedRef = useRef(false);
  // The field unmounts in the same commit as the chat closes, so React
  // Native's blur misses and the keyboard stays up (as search's F04). A layout
  // cleanup runs before the native view goes.
  useLayoutEffect(
    () => () => {
      if (focusedRef.current) void KeyboardController.dismiss();
    },
    [],
  );
  return (
    <TextInput
      accessibilityLabel={placeholder}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.textTertiary}
      multiline
      maxLength={MESSAGE_MAX_LENGTH}
      onFocus={() => {
        focusedRef.current = true;
        setFocused(true);
      }}
      onBlur={() => {
        focusedRef.current = false;
        setFocused(false);
      }}
      selectionColor={colors.accent}
      cursorColor={colors.accent}
      style={[
        INPUT,
        {
          flex: 1,
          minHeight: FIELD.minHeight,
          maxHeight: FIELD.maxHeight,
          paddingVertical: FIELD.paddingVertical,
          paddingHorizontal: FIELD.paddingHorizontal,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: focused ? colors.focus : colors.borderStrong,
          backgroundColor: colors.surface,
          color: colors.textPrimary,
          textAlignVertical: "top",
          boxShadow: focused ? `0 0 0 ${FOCUS_RING}px ${colors.focus}` : undefined,
        },
      ]}
    />
  );
}
