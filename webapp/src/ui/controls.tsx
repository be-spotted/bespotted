import React, { useId } from "react";

import { MdiIcon } from "./MdiIcon";

export function Spinner({ size = 24, label }: { size?: number; label?: string }) {
  return (
    <span
      className="loading-spinner"
      role={label ? "status" : undefined}
      aria-label={label}
      style={{ width: size, height: size }}
    />
  );
}

type ButtonMode = "contained" | "tonal" | "outlined" | "text";

export function Button({
  children,
  mode = "text",
  icon,
  iconAfter = false,
  loading = false,
  disabled = false,
  danger = false,
  compact = false,
  className,
  onClick,
  type = "button",
  ariaLabel,
}: React.PropsWithChildren<{
  mode?: ButtonMode;
  icon?: string;
  iconAfter?: boolean;
  loading?: boolean;
  disabled?: boolean;
  danger?: boolean;
  compact?: boolean;
  className?: string;
  onClick?: () => void;
  type?: "button" | "submit";
  ariaLabel?: string;
}>) {
  const iconNode = loading ? (
    <Spinner size={18} />
  ) : icon ? (
    <MdiIcon path={icon} size={18} />
  ) : null;
  return (
    <button
      type={type}
      className={[
        "md-button",
        `md-button-${mode}`,
        danger ? "md-button-danger" : "",
        compact ? "md-button-compact" : "",
        className ?? "",
      ].join(" ")}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {!iconAfter ? iconNode : null}
      <span className="md-label-large">{children}</span>
      {iconAfter ? iconNode : null}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  onClick,
  size = 24,
  disabled = false,
  loading = false,
  className,
  pressed,
  tone,
  menu,
}: {
  icon: string;
  label: string;
  onClick?: () => void;
  size?: number;
  disabled?: boolean;
  loading?: boolean;
  className?: string;
  pressed?: boolean;
  tone?: "primary" | "variant" | "error";
  menu?: { expanded: boolean };
}) {
  return (
    <button
      type="button"
      className={`icon-button${tone ? ` tone-${tone}` : ""}${className ? ` ${className}` : ""}`}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      aria-haspopup={menu ? "menu" : undefined}
      aria-expanded={menu?.expanded}
      disabled={disabled || loading}
      onClick={onClick}
    >
      {loading ? <Spinner size={20} /> : <MdiIcon path={icon} size={size} />}
    </button>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`md-switch${checked ? " on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="md-switch-thumb" />
    </button>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  multiline = false,
  maxLength,
  error,
  help,
  counter,
  autoFocus,
  inputRef,
  onBlur,
  onSubmit,
  rows = 4,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  error?: string | boolean | null;
  help?: string | null;
  /** A length counter, right-aligned on the help line ("12/1000"). */
  counter?: string | null;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement & HTMLTextAreaElement>;
  onBlur?: () => void;
  onSubmit?: () => void;
  rows?: number;
}) {
  const id = useId();
  const helpId = `${id}-help`;
  const message = typeof error === "string" ? error : help;
  const shared = {
    id,
    value,
    placeholder,
    maxLength,
    autoFocus,
    onBlur,
    "aria-invalid": !!error || undefined,
    "aria-describedby": message ? helpId : undefined,
    className: "md-text-input md-body-large",
  };
  return (
    <div className={`md-text-field${error ? " has-error" : ""}`}>
      <label htmlFor={id} className="md-text-field-label md-label-medium">
        {label}
      </label>
      {multiline ? (
        <textarea
          {...shared}
          ref={inputRef}
          rows={rows}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          {...shared}
          ref={inputRef}
          type="text"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && onSubmit) {
              event.preventDefault();
              onSubmit();
            }
          }}
        />
      )}
      {message || counter ? (
        <span className="md-text-field-foot md-body-small">
          <span id={helpId} className="md-text-field-help" aria-live="polite">
            {message}
          </span>
          {counter ? <span className="md-text-field-counter">{counter}</span> : null}
        </span>
      ) : null}
    </div>
  );
}
