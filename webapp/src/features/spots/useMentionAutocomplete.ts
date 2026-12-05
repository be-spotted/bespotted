import { useEffect, useState, type KeyboardEvent, type RefObject } from "react";

import { insertMention, mentionQueryAt } from "@shared/features/spots/mentions";
import { useMentionSearch, type MentionSource, type MentionSuggestion } from "@shared/features/spots/useMentionSearch";

export type { MentionSource, MentionSuggestion };

type TextField = HTMLInputElement | HTMLTextAreaElement;

// "@" plus a letter in a caption or reply field suggests people to mention.
// Escape closes only the list: the field keeps focus and its sheet stays open.
export function useMentionAutocomplete({
  source,
  value,
  onChange,
  fieldRef,
  listId,
}: {
  source: MentionSource;
  value: string;
  onChange: (value: string) => void;
  fieldRef: RefObject<TextField | null>;
  listId: string;
}) {
  const [caret, setCaret] = useState<number | null>(null);
  const [closedKey, setClosedKey] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(0);
  const query = caret === null ? null : mentionQueryAt(value, caret);
  const key = query ? `${query.start}:${query.query}` : null;
  const phrase = query && key !== closedKey ? query.query.toLowerCase() : "";
  const suggestions = useMentionSearch(source, phrase);
  const open = !!phrase && suggestions.length > 0;

  useEffect(() => setHighlight(0), [key, suggestions]);

  const trackCaret = (field: TextField) =>
    setCaret(field.selectionStart === field.selectionEnd ? field.selectionStart : null);

  const pick = (suggestion: MentionSuggestion) => {
    if (!query || caret === null) return;
    const next = insertMention(value, query, caret, suggestion.handle);
    onChange(next.text);
    setCaret(next.caret);
    requestAnimationFrame(() => {
      fieldRef.current?.focus();
      fieldRef.current?.setSelectionRange(next.caret, next.caret);
    });
  };

  const onKeyDown = (event: KeyboardEvent<TextField>) => {
    if (!open) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlight((index) => (index + step + suggestions.length) % suggestions.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      pick(suggestions[highlight] ?? suggestions[0]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setClosedKey(key);
    }
  };

  const optionId = (index: number) => `${listId}-option-${index}`;
  return {
    open,
    suggestions,
    highlight,
    optionId,
    pick,
    fieldProps: {
      "aria-autocomplete": "list" as const,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open ? optionId(highlight) : undefined,
      onKeyDown,
      onInput: (event: { currentTarget: TextField }) => trackCaret(event.currentTarget),
      onSelect: (event: { currentTarget: TextField }) => trackCaret(event.currentTarget),
      onBlur: () => setCaret(null),
    },
  };
}

export type MentionAutocomplete = ReturnType<typeof useMentionAutocomplete>;
