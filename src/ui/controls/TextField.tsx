import React, { useState } from "react";
import { Text, TextInput, View, type TextInputProps } from "react-native";

import { useUiTheme } from "../theme/UiTheme";
import { radius, space } from "../tokens/webTokens";

// webapp/src/styles/controls.css .md-text-field: the label stays visible above
// the field, help or error text under it. Focus is the field's own border
// (1px plus a 1px ring), so the box never changes size.
const FIELD = { minHeight: 48, paddingVertical: 10, paddingHorizontal: 14 } as const;
const LABEL = { fontSize: 12, lineHeight: 16, fontWeight: "500" } as const;
const INPUT = { fontSize: 16, lineHeight: 24 } as const;
const HELP = { fontSize: 12, lineHeight: 16 } as const;
const FOCUS_RING = 1;

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  rows = 4,
  maxLength,
  error,
  help,
  counter,
  disabled = false,
  autoFocus,
  onBlur,
  onSubmit,
  inputRef,
  keyboardType,
  autoCapitalize,
  previewFocused = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  maxLength?: number;
  error?: string | boolean | null;
  help?: string | null;
  // A length counter at the end of the help line ("12/1000").
  counter?: string | null;
  disabled?: boolean;
  autoFocus?: boolean;
  onBlur?: () => void;
  onSubmit?: () => void;
  inputRef?: React.Ref<TextInput>;
  keyboardType?: TextInputProps["keyboardType"];
  autoCapitalize?: TextInputProps["autoCapitalize"];
  previewFocused?: boolean;
}) {
  const { colors } = useUiTheme();
  const [focused, setFocused] = useState(false);
  const message = typeof error === "string" ? error : help;
  const ring = focused || previewFocused;
  const borderColor = error ? colors.danger : ring ? colors.focus : colors.borderStrong;
  return (
    <View style={{ gap: space[1] }}>
      <Text style={[LABEL, { color: colors.textSecondary }]}>{label}</Text>
      <TextInput
        ref={inputRef}
        accessibilityLabel={label}
        accessibilityHint={message ?? undefined}
        accessibilityState={{ disabled }}
        editable={!disabled}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        multiline={multiline}
        numberOfLines={multiline ? rows : undefined}
        maxLength={maxLength}
        autoFocus={autoFocus}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        submitBehavior={multiline ? "newline" : "blurAndSubmit"}
        onSubmitEditing={multiline ? undefined : onSubmit}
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
            minHeight: multiline ? INPUT.lineHeight * rows + FIELD.paddingVertical * 2 : FIELD.minHeight,
            paddingVertical: FIELD.paddingVertical,
            paddingHorizontal: FIELD.paddingHorizontal,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor,
            backgroundColor: colors.surface,
            color: disabled ? colors.textTertiary : colors.textPrimary,
            textAlignVertical: multiline ? "top" : "center",
            boxShadow: ring ? `0 0 0 ${FOCUS_RING}px ${colors.focus}` : undefined,
          },
        ]}
      />
      {message || counter ? (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space[3] }}>
          <Text accessibilityLiveRegion="polite" style={[HELP, { flex: 1, minWidth: 0, color: error ? colors.danger : colors.textSecondary }]}>
            {message}
          </Text>
          {counter ? <Text style={[HELP, { color: colors.textTertiary, fontVariant: ["tabular-nums"] }]}>{counter}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
