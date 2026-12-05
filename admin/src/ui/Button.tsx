import type { ComponentPropsWithRef } from "react";

export type ButtonVariant = "default" | "primary" | "quiet" | "danger" | "dangerSolid";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  default: "btn",
  primary: "btn btn-primary",
  quiet: "btn btn-quiet",
  danger: "btn btn-danger",
  dangerSolid: "btn btn-danger-solid",
};

type Props = Omit<ComponentPropsWithRef<"button">, "className"> & {
  variant?: ButtonVariant;
  small?: boolean;
  // Keeps the label and adds a spinner, so the button does not change width.
  busy?: boolean;
};

export function Button({ variant = "default", small, busy, type = "button", disabled, children, ...rest }: Props) {
  return (
    <button
      {...rest}
      type={type}
      className={`${VARIANT_CLASS[variant]}${small ? " btn-small" : ""}`}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy ? <span className="spinner" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
