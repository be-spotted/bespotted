import { useId, type ReactNode } from "react";

type InputMode = "text" | "decimal" | "numeric" | "url";

type TextFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
  error?: string | null;
  counter?: { max: number };
  placeholder?: string;
  maxLength?: number;
  inputMode?: InputMode;
  disabled?: boolean;
  autoFocus?: boolean;
  name?: string;
};

export function TextField({ label, value, onChange, hint, error, counter, placeholder, maxLength, inputMode, disabled, autoFocus, name }: TextFieldProps) {
  const id = useId();
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const hasHelp = hint !== undefined || counter !== undefined;
  const describedBy = [hasHelp ? helpId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        className="input"
        value={value}
        placeholder={placeholder}
        maxLength={maxLength ?? counter?.max}
        inputMode={inputMode}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? <span className="field-error" id={errorId}>{error}</span> : null}
      {hasHelp ? (
        <span className="field-help" id={helpId}>
          <span>{hint}</span>
          {counter ? <span className="num">{value.length}/{counter.max}</span> : null}
        </span>
      ) : null}
    </div>
  );
}

type ChoiceGroupProps<T extends string> = {
  legend: string;
  name: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T | undefined;
  onChange: (value: T) => void;
  hint?: ReactNode;
  disabled?: boolean;
  columns?: boolean;
  children?: ReactNode;
};

export function ChoiceGroup<T extends string>({ legend, name, options, value, onChange, hint, disabled, columns, children }: ChoiceGroupProps<T>) {
  return (
    <fieldset className="group" disabled={disabled}>
      <legend>{legend}</legend>
      <div className={columns ? "choice-list" : undefined}>
        {options.map((option) => (
          <label key={option.value} className="choice">
            <input type="radio" name={name} checked={value === option.value} onChange={() => onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
      {children}
      {hint ? <span className="group-hint">{hint}</span> : null}
    </fieldset>
  );
}

type CheckboxProps = { label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void };

export function Checkbox({ label, checked, disabled, onChange }: CheckboxProps) {
  return (
    <label className="choice">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}
