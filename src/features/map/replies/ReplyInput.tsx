import React, { useState, type Ref } from "react";
import { TextInput, type NativeSyntheticEvent, type TextInputSelectionChangeEventData } from "react-native";

import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius } from "../../../ui/tokens/webTokens";
import { REPLY_MAX_LENGTH } from "./replyLogic";

// spotDetail.css .reply-input on .md-text-input: grows with the text from 44
// to 160px, then scrolls inside. Send on the keyboard sends, as Enter does on
// the web. No `flex: 1` on the field: its parent has no height of its own, so
// a flex basis of 0 kept the field at its minimum height whatever was typed.
const FIELD = { minHeight: 44, maxHeight: 160, paddingVertical: 10, paddingHorizontal: 14 } as const;
const INPUT = { fontSize: 16, lineHeight: 24 } as const;

export function ReplyInput({
  ref,
  accessibilityLabel,
  maxLength = REPLY_MAX_LENGTH,
  onChangeText,
  onSubmit,
  onSelectionChange,
  onBlur,
  placeholder,
  value,
}: {
  ref?: Ref<TextInput>;
  accessibilityLabel: string;
  maxLength?: number;
  onChangeText: (body: string) => void;
  onSubmit: () => void;
  onSelectionChange?: (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => void;
  onBlur?: () => void;
  placeholder: string;
  value: string;
}) {
  const { colors } = useUiTheme();
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      ref={ref}
      accessibilityLabel={accessibilityLabel}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textTertiary}
      multiline
      returnKeyType="send"
      submitBehavior="submit"
      onSubmitEditing={onSubmit}
      onSelectionChange={onSelectionChange}
      maxLength={maxLength}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        onBlur?.();
      }}
      selectionColor={colors.accent}
      cursorColor={colors.accent}
      style={[
        INPUT,
        {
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
        },
      ]}
    />
  );
}
