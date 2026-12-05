import type { Ref } from "react";

import { MdiIcon } from "../../../ui/MdiIcon";

// like: the heart, in --bs-like when on. danger: delete. neutral: the rest,
// in the accent when on (a saved post).
export type PostActionTone = "neutral" | "like" | "danger";

// The only two sizes. regular: posts (22px icon in a 40px circle, a 44px
// target). compact: replies (18px icon in a 28px circle on a 32px line, the
// 44px target kept by a hit area that adds no height).
export type PostActionSize = "regular" | "compact";
export const ICON_SIZE: Record<PostActionSize, number> = { regular: 22, compact: 18 };

export type PostActionButtonProps = {
  icon: string;
  label: string;
  onClick: () => void;
  tone?: PostActionTone;
  size?: PostActionSize;
  active?: boolean;
  pressed?: boolean;
  count?: number;
  buttonRef?: Ref<HTMLButtonElement>;
  menu?: { expanded: boolean };
};

// The one icon action of a post or a reply, tertiary until hovered or on.
export function PostActionButton({
  icon,
  label,
  onClick,
  tone = "neutral",
  size = "regular",
  active = false,
  pressed,
  count = 0,
  buttonRef,
  menu,
}: PostActionButtonProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`post-action tone-${tone} size-${size}${active ? " active" : ""}`}
      aria-label={count > 0 ? `${label} (${count})` : label}
      title={label}
      aria-pressed={pressed}
      aria-haspopup={menu ? "menu" : undefined}
      aria-expanded={menu?.expanded}
      onClick={onClick}
    >
      <span className="post-action-icon">
        <MdiIcon path={icon} size={ICON_SIZE[size]} />
      </span>
      {count > 0 ? <span className="post-action-count" aria-hidden="true">{count}</span> : null}
    </button>
  );
}
