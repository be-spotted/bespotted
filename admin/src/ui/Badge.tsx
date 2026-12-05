import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "accent" | "danger" | "outline";

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: "badge",
  accent: "badge badge-accent",
  danger: "badge badge-danger",
  outline: "badge badge-outline",
};

type Props = { tone?: BadgeTone; label?: string; children: ReactNode };

export function Badge({ tone = "neutral", label, children }: Props) {
  return (
    <span className={TONE_CLASS[tone]} aria-label={label}>
      {children}
    </span>
  );
}
