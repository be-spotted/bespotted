import { focusSibling, rovingIndex } from "./rovingKeys";

export type SegmentOption<T extends string | number> = { value: T; label: string; title?: string };

type Props<T extends string | number> = {
  label: string;
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  disabled?: boolean;
  onChange: (value: T) => void;
};

export function SegmentedControl<T extends string | number>({ label, options, value, disabled, onChange }: Props<T>) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option, index) => {
        const checked = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            title={option.title}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => {
              const next = rovingIndex(event, index, options.length);
              if (next === null) return;
              onChange(options[next].value);
              focusSibling(event, '[role="radio"]', next);
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
