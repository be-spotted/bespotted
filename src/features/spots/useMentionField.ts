import { useRef, useState } from "react";
import type { NativeSyntheticEvent, TextInput, TextInputSelectionChangeEventData } from "react-native";

import { insertMention, mentionQueryAt } from "./mentions";
import { useMentionSearch, type MentionSource, type MentionSuggestion } from "./useMentionSearch";

// webapp/src/features/spots/useMentionAutocomplete.ts for a native field: "@"
// plus a letter before the caret suggests people; picking one writes the
// handle and puts the caret after it.
export function useMentionField({
  source,
  value,
  onChange,
}: {
  source: MentionSource;
  value: string;
  onChange: (value: string) => void;
}) {
  const fieldRef = useRef<TextInput>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const query = caret === null ? null : mentionQueryAt(value, Math.min(caret, value.length));
  const phrase = query ? query.query.toLowerCase() : "";
  const suggestions = useMentionSearch(source, phrase);
  const open = !!phrase && suggestions.length > 0;

  const pick = (suggestion: MentionSuggestion) => {
    if (!query || caret === null) return;
    const next = insertMention(value, query, caret, suggestion.handle);
    onChange(next.text);
    setCaret(next.caret);
    requestAnimationFrame(() => fieldRef.current?.setSelection(next.caret, next.caret));
  };

  return {
    open,
    suggestions,
    pick,
    fieldRef,
    fieldProps: {
      onSelectionChange: (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
        const { start, end } = event.nativeEvent.selection;
        setCaret(start === end ? start : null);
      },
      onBlur: () => setCaret(null),
    },
  };
}

