import { useRef, useState, type RefObject } from "react";
import type { NativeSyntheticEvent, TextInput, TextInputSelectionChangeEventData } from "react-native";

import { insertMention, mentionQueryAt } from "./mentions";
import { useMentionSearch, type MentionSource, type MentionSuggestion } from "./useMentionSearch";

export type { MentionSource, MentionSuggestion };

// "@" plus a letter in the caption suggests people to mention, as on the web
// (webapp useMentionAutocomplete). The caret comes from the field's selection
// events; a pick puts "@handle " in and the caret after it.
export function useMentionInput({
  source,
  value,
  onChange,
  inputRef,
}: {
  source: MentionSource;
  value: string;
  onChange: (value: string) => void;
  inputRef: RefObject<TextInput | null>;
}) {
  const [caret, setCaret] = useState<number | null>(null);
  const [selection, setSelection] = useState<{ start: number; end: number } | undefined>(undefined);
  const caretRef = useRef<number | null>(null);
  const query = caret === null ? null : mentionQueryAt(value, caret);
  const phrase = query ? query.query.toLowerCase() : "";
  const suggestions = useMentionSearch(source, phrase);
  const open = !!phrase && suggestions.length > 0;

  const track = (next: number | null) => {
    caretRef.current = next;
    setCaret(next);
  };

  const pick = (suggestion: MentionSuggestion) => {
    const at = caretRef.current;
    if (!query || at === null) return;
    const next = insertMention(value, query, at, suggestion.handle);
    onChange(next.text);
    track(next.caret);
    // The caret is set once and then left to the person again.
    setSelection({ start: next.caret, end: next.caret });
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      setSelection(undefined);
    });
  };

  return {
    open,
    pick,
    suggestions,
    fieldProps: {
      selection,
      onSelectionChange: (event: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
        const { start, end } = event.nativeEvent.selection;
        track(start === end ? start : null);
      },
      onBlur: () => track(null),
    },
  };
}

export type MentionInput = ReturnType<typeof useMentionInput>;
