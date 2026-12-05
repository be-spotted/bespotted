import type { ReactNode } from "react";

type Props = {
  as?: "article" | "section" | "div";
  className?: string;
  busy?: boolean;
  label?: string;
  children: ReactNode;
};

export function Card({ as: Tag = "div", className, busy, label, children }: Props) {
  return (
    <Tag className={className ? `card ${className}` : "card"} aria-busy={busy || undefined} aria-label={label}>
      {children}
    </Tag>
  );
}
