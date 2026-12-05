import { ProfileAvatar } from "../../ui/Avatar";
import { mediaUrlFor } from "../../lib/media";
import type { MentionAutocomplete } from "./useMentionAutocomplete";

export function MentionSuggestions({
  autocomplete,
  id,
  label,
  placement,
}: {
  autocomplete: MentionAutocomplete;
  id: string;
  label: string;
  placement: "below" | "above";
}) {
  if (!autocomplete.open) return null;
  return (
    <div className={`mention-suggestions ${placement}`} id={id} role="listbox" aria-label={label}>
      {autocomplete.suggestions.map((item, index) => (
        <button
          key={item.id}
          id={autocomplete.optionId(index)}
          type="button"
          role="option"
          tabIndex={-1}
          aria-selected={index === autocomplete.highlight}
          className={`mention-suggestion${index === autocomplete.highlight ? " highlighted" : ""}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => autocomplete.pick(item)}
        >
          <ProfileAvatar avatarUri={mediaUrlFor(item.avatarUrl)} name={item.displayName} size={28} />
          <span className="mention-suggestion-text">
            <span className="mention-suggestion-name one-line">{item.displayName}</span>
            <span className="mention-suggestion-handle one-line">@{item.handle}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
