import React, { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";

import type { AppLanguage } from "../../app/types";
import { MENTION_COPY } from "../../i18n/mentionCopy";
import { textLength, withinLimit } from "../../lib/text";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { space } from "../../ui/tokens/webTokens";
import { useSearchText } from "../map/search/useSearchText";
import { MentionSuggestionList } from "./MentionSuggestionList";
import { useMentionInput, type MentionSource } from "./useMentionInput";

export const CAPTION_MAX_LENGTH = 280;

// webapp composer.css .caption-input and .caption-meta: 17/24 text with no
// spell check squiggles (tags, mentions and place codes are not words), a
// fixed minimum height and a line under it, and an error and counter line
// that always keeps its height.
const INPUT = { fontSize: 17, lineHeight: 24 } as const;
const META = { fontSize: 11, lineHeight: 16, fontWeight: "500" } as const;
const ERROR = { fontSize: 13, lineHeight: 16 } as const;
const MIN_HEIGHT = { docked: 68, panel: 112 } as const;
const MAX_HEIGHT = 240;

export function ComposerCaptionField({
  autoFocus,
  disabled = false,
  docked,
  error,
  label,
  language,
  mentionSource,
  onBlur,
  onChange,
  onFocus,
  placeholder,
  value,
}: {
  autoFocus: boolean;
  disabled?: boolean;
  docked: boolean;
  error: string | null;
  label: string;
  language: AppLanguage;
  mentionSource: MentionSource;
  onBlur: () => void;
  onChange: (value: string) => void;
  onFocus: () => void;
  placeholder: string;
  value: string;
}) {
  const { colors } = useUiTheme();
  const inputRef = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  // A keystroke renders this field; the screen that holds the draft follows
  // in a transition.
  const { text, change: send } = useSearchText(value, onChange);
  const change = (next: string) => send(withinLimit(next, text, CAPTION_MAX_LENGTH));
  const mentions = useMentionInput({ source: mentionSource, value: text, onChange: change, inputRef });
  const line = error ? colors.danger : focused ? colors.accent : colors.border;
  return (
    <View style={{ zIndex: 5 }}>
      <View style={{ borderBottomWidth: 1, borderBottomColor: line }}>
        <TextInput
          ref={inputRef}
          accessibilityLabel={label}
          accessibilityHint={error ?? undefined}
          autoFocus={autoFocus}
          multiline
          editable={!disabled}
          spellCheck={false}
          autoCorrect={false}
          placeholder={placeholder}
          placeholderTextColor={colors.textTertiary}
          value={text}
          onChangeText={change}
          selection={mentions.fieldProps.selection}
          onSelectionChange={mentions.fieldProps.onSelectionChange}
          onFocus={() => {
            setFocused(true);
            onFocus();
          }}
          onBlur={() => {
            setFocused(false);
            mentions.fieldProps.onBlur();
            onBlur();
          }}
          textAlignVertical="top"
          style={[
            INPUT,
            {
              minHeight: docked ? MIN_HEIGHT.docked : MIN_HEIGHT.panel,
              maxHeight: MAX_HEIGHT,
              paddingVertical: space[2],
              paddingHorizontal: 0,
              color: colors.textPrimary,
            },
          ]}
        />
        <MentionSuggestionList input={mentions} label={MENTION_COPY[language].list} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space[2], marginTop: space[1] }}>
        <Text accessibilityLiveRegion="polite" style={[ERROR, { flex: 1, color: colors.danger }]}>
          {error ?? " "}
        </Text>
        <Text style={[META, { color: colors.textTertiary }]}>
          {textLength(text)}/{CAPTION_MAX_LENGTH}
        </Text>
      </View>
    </View>
  );
}
