import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";

import { REACTION_EMOJI, REACTION_GLYPHS, type ReactionsCopy } from "@shared/features/messages/messageReactions";
import type { ReactionEmoji } from "@shared/lib/api/messagesApi";

import { MdiIcon } from "../../ui/MdiIcon";

const GAP = 6;
const EDGE = 8;

export type MenuAction = { label: string; icon: string; danger?: boolean; run: () => void };

type ReactionMenuProps = {
  anchor: RefObject<HTMLElement | null>;
  trigger: RefObject<HTMLElement | null>;
  alignEnd: boolean;
  takeFocus: boolean;
  copy: ReactionsCopy;
  current: string | null;
  action: MenuAction | null;
  onPick: (emoji: ReactionEmoji) => void;
  onClose: (refocus: boolean) => void;
};

// One row of emoji over the bubble, with the message's own action under it
// when it opened from a long press.
export function ReactionMenu({ anchor, trigger, alignEnd, takeFocus, copy, current, action, onPick, onClose }: ReactionMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const bubble = anchor.current?.getBoundingClientRect();
    const menu = menuRef.current;
    if (!bubble || !menu) return;
    const { offsetWidth: width, offsetHeight: height } = menu;
    const above = bubble.top - GAP - height;
    const top = above >= EDGE ? above : Math.min(bubble.bottom + GAP, window.innerHeight - height - EDGE);
    const start = alignEnd ? bubble.right - width : bubble.left;
    const left = Math.min(Math.max(EDGE, start), window.innerWidth - width - EDGE);
    setPosition({ top, left });
  }, [alignEnd, anchor]);

  const placed = position !== null;
  useLayoutEffect(() => {
    if (!placed || !takeFocus) return;
    const menu = menuRef.current;
    (menu?.querySelector<HTMLElement>("[aria-checked='true']") ?? menu?.querySelector<HTMLElement>("button"))?.focus();
  }, [placed, takeFocus]);

  useLayoutEffect(() => {
    // Capture, so Escape closes only the menu and not the chat under it.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Tab") return;
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || trigger.current?.contains(target)) return;
      onClose(false);
    };
    const onMove = () => onClose(false);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [onClose, trigger]);

  const moveFocus = (event: KeyboardEvent) => {
    const all = Array.from(menuRef.current?.querySelectorAll<HTMLElement>("button") ?? []);
    const at = all.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "ArrowRight" || event.key === "ArrowDown" ? (at + 1) % all.length
      : event.key === "ArrowLeft" || event.key === "ArrowUp" ? (at - 1 + all.length) % all.length
      : event.key === "Home" ? 0
      : event.key === "End" ? all.length - 1
      : null;
    if (next === null) return;
    event.preventDefault();
    all[next]?.focus();
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={copy.picker}
      className="reaction-menu"
      style={position ? { top: position.top, left: position.left } : { visibility: "hidden" }}
      onKeyDown={moveFocus}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="reaction-menu-row">
        {REACTION_EMOJI.map((emoji) => (
          <button
            key={emoji}
            type="button"
            role="menuitemradio"
            aria-checked={current === emoji}
            aria-label={copy.names[emoji]}
            title={copy.names[emoji]}
            className="reaction-menu-emoji"
            onClick={(event) => {
              onPick(emoji);
              // A keyboard press has no click count: only then focus goes back.
              onClose(event.detail === 0);
            }}
          >
            {REACTION_GLYPHS[emoji]}
          </button>
        ))}
      </div>
      {action ? (
        <button
          type="button"
          role="menuitem"
          className={`reaction-menu-action${action.danger ? " danger" : ""}`}
          onClick={() => {
            onClose(false);
            action.run();
          }}
        >
          <MdiIcon path={action.icon} size={20} />
          <span>{action.label}</span>
        </button>
      ) : null}
    </div>,
    document.body,
  );
}
