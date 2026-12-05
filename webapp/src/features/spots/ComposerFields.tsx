import { useId, useRef, useState } from "react";

import type { AppLanguage } from "@shared/app/types";
import { MENTION_COPY } from "@shared/i18n/mentionCopy";
import { textLength, withinLimit } from "@shared/lib/text";

import { MentionSuggestions } from "./MentionSuggestions";
import { useMentionAutocomplete, type MentionSource } from "./useMentionAutocomplete";

const CAPTION_MAX_LENGTH = 280;

export function SpotCaptionField({
  autoFocus,
  disabled,
  error,
  label,
  mentionCtx,
  onBlur,
  onChange,
  placeholder,
  value,
}: {
  autoFocus: boolean;
  disabled: boolean;
  error: string | null;
  label: string;
  mentionCtx: MentionSource & { language: AppLanguage };
  onBlur: (next: EventTarget | null) => void;
  onChange: (value: string) => void;
  placeholder: string;
  value: string;
}) {
  const [focused, setFocused] = useState(false);
  const errorId = useId();
  const listId = useId();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const change = (next: string) => onChange(withinLimit(next, value, CAPTION_MAX_LENGTH));
  const mentions = useMentionAutocomplete({ source: mentionCtx, value, onChange: change, fieldRef, listId });
  return (
    <div>
      <div className={`caption-field mention-anchor${error ? " error" : focused ? " focused" : ""}`}>
        <textarea
          ref={fieldRef}
          {...mentions.fieldProps}
          aria-label={label}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? errorId : undefined}
          autoFocus={autoFocus}
          className="caption-input"
          disabled={disabled}
          spellCheck={false}
          placeholder={placeholder}
          value={value}
          onFocus={() => setFocused(true)}
          onBlur={(event) => {
            setFocused(false);
            mentions.fieldProps.onBlur();
            onBlur(event.relatedTarget);
          }}
          onChange={(event) => change(event.target.value)}
        />
        <MentionSuggestions
          autocomplete={mentions}
          id={listId}
          label={MENTION_COPY[mentionCtx.language].list}
          placement="below"
        />
      </div>
      <div className="caption-meta">
        <span id={errorId} className="inline-error" aria-live="polite">
          {error ?? " "}
        </span>
        <span className="md-label-small muted">{textLength(value)}/{CAPTION_MAX_LENGTH}</span>
      </div>
    </div>
  );
}
