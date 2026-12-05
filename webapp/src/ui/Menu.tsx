import { mdiCheck, mdiDotsHorizontal } from "@mdi/js";
import { menuMotion } from "@shared/ui/tokens/menuMotion";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { openHistoryLayer } from "../lib/backHistory";
import { springEasing, supportsLinearEasing } from "../lib/springEasing";
import { CountBadge } from "./CountBadge";
import { IconButton } from "./controls";
import { MdiIcon } from "./MdiIcon";

const GAP = 4;
const EDGE = 8;

// One row of a menu. A row with href is a real link; danger is for delete and block only.
// The account menu also uses a picture in place of the icon, a second line,
// a count at the row's end and a line above a row that starts a group.
export type MenuItem = {
  key: string;
  label: string;
  icon?: string;
  leading?: ReactNode;
  subtitle?: string;
  count?: number;
  divided?: boolean;
  href?: string;
  external?: boolean;
  tone?: "danger";
  /** A row of a single choice: set on every row of the group, true on the current one. */
  checked?: boolean;
  run: () => void;
};

const ROW = "[role^='menuitem']";

const buttonIn = (anchor: HTMLElement | null) =>
  anchor?.matches("button") ? anchor : anchor?.querySelector<HTMLElement>("button");

// Open state of one menu and its anchor. Closing with refocus puts focus back
// on the button that opened it (Escape, Tab, a picked row).
export function useMenu<T extends HTMLElement>() {
  const anchorRef = useRef<T>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonIn(anchorRef.current)?.focus();
  }, []);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  return { anchorRef, open, toggle, close };
}

// The one popup menu: the share menu, the "more" menu of a post, a reply or a
// profile. Fixed under its button (above it near the bottom edge), first row
// (or the checked one) focused, arrows move, Escape, Tab, a scroll or a tap
// outside close it. `align` lines it up with its button's end (default) or
// start. With `follow` a resize or a scroll does not close it: it stays with
// its button, checked once a frame, since a composer chip's menu opens as the
// phone keyboard goes down and the sheet settles under it for a while.
export function Menu({
  anchor,
  label,
  items,
  onClose,
  className,
  align = "end",
  follow = false,
}: {
  anchor: RefObject<HTMLElement | null>;
  label: string;
  items: MenuItem[];
  onClose: (refocus: boolean) => void;
  className?: string;
  align?: "start" | "end";
  follow?: boolean;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [position, setPosition] = useState<{ top: number; left: number; origin: string } | null>(null);

  const placedAt = useRef("");
  const place = useCallback(() => {
    const button = anchor.current?.getBoundingClientRect();
    const menu = menuRef.current;
    if (!button || !menu) return;
    const { offsetWidth: width, offsetHeight: height } = menu;
    const at = `${button.left} ${button.top} ${button.width} ${width} ${height} ${window.innerWidth} ${window.innerHeight}`;
    if (at === placedAt.current) return;
    placedAt.current = at;
    const below = button.bottom + GAP;
    const top = below + height > window.innerHeight - EDGE ? Math.max(EDGE, button.top - GAP - height) : below;
    const left = Math.min(Math.max(EDGE, align === "start" ? button.left : button.right - width), window.innerWidth - width - EDGE);
    // It grows out of the middle of its button.
    const origin = `${button.left + button.width / 2 - left}px ${button.top + button.height / 2 - top}px`;
    setPosition({ top, left, origin });
  }, [anchor, align]);

  useLayoutEffect(place, [place]);

  useEffect(() => {
    if (!follow) return;
    let frame = requestAnimationFrame(function track() {
      place();
      frame = requestAnimationFrame(track);
    });
    return () => cancelAnimationFrame(frame);
  }, [follow, place]);

  // Back closes the menu, not the panel under it.
  useEffect(() => openHistoryLayer(() => closeRef.current(true)), []);

  // A hidden element cannot take focus, so this waits for the position.
  const placed = position !== null;
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!placed || !menu) return;
    (menu.querySelector<HTMLElement>("[aria-checked='true']") ?? menu.querySelector<HTMLElement>(ROW))?.focus();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { fromScale, fadeMs, spring, settleMs } = menuMotion;
    const easing = supportsLinearEasing() ? springEasing(spring, settleMs) : "cubic-bezier(0.2, 0, 0, 1)";
    menu.animate({ transform: [`scale(${fromScale})`, "scale(1)"] }, { duration: settleMs, easing });
    menu.animate({ opacity: [0, 1] }, { duration: fadeMs, easing: "linear" });
  }, [placed]);

  useLayoutEffect(() => {
    // Capture, so Escape closes only the menu and never reaches the panel
    // escape chain, which skips events that are already handled.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" && event.key !== "Tab") return;
      event.preventDefault();
      onClose(true);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || anchor.current?.contains(target)) return;
      onClose(false);
    };
    const onMove = () => {
      if (!follow) onClose(false);
    };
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
  }, [anchor, onClose, follow]);

  const moveFocus = (event: React.KeyboardEvent) => {
    const all = Array.from(menuRef.current?.querySelectorAll<HTMLElement>(ROW) ?? []);
    const current = all.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === "ArrowDown" ? (current + 1) % all.length
      : event.key === "ArrowUp" ? (current - 1 + all.length) % all.length
      : event.key === "Home" ? 0
      : event.key === "End" ? all.length - 1
      : null;
    if (next === null) return;
    event.preventDefault();
    all[next]?.focus();
  };

  // A link opens before the menu goes away, so it is closed a task later.
  // A button closes first, so a dialog it opens takes focus from the trigger.
  const pick = (item: MenuItem) => {
    if (item.href) {
      item.run();
      setTimeout(() => onClose(true), 0);
      return;
    }
    onClose(true);
    item.run();
  };

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={label}
      className={`menu${className ? ` ${className}` : ""}`}
      style={position ? { top: position.top, left: position.left, transformOrigin: position.origin } : { visibility: "hidden" }}
      onKeyDown={moveFocus}
      onClick={(event) => event.stopPropagation()}
    >
      {items.map((item) => {
        const className = `menu-item${item.tone ? ` tone-${item.tone}` : ""}${item.divided ? " divided" : ""}${item.subtitle ? " two-line" : ""}`;
        const count = item.count ?? 0;
        const content = (
          <>
            {item.checked !== undefined ? (
              <span className="menu-item-check" aria-hidden="true">
                {item.checked ? <MdiIcon path={mdiCheck} size={20} /> : null}
              </span>
            ) : null}
            {item.leading ? (
              <span className="menu-item-leading" aria-hidden="true">
                {item.leading}
              </span>
            ) : item.icon ? (
              <MdiIcon path={item.icon} size={20} />
            ) : null}
            <span className="menu-item-text">
              <span>{item.label}</span>
              {item.subtitle ? <small>{item.subtitle}</small> : null}
            </span>
            <CountBadge count={count} />
          </>
        );
        const name = count > 0 ? `${item.label} (${count})` : undefined;
        return item.href ? (
          <a
            key={item.key}
            role="menuitem"
            aria-label={name}
            className={className}
            href={item.href}
            {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            onClick={() => pick(item)}
          >
            {content}
          </a>
        ) : (
          <button
            key={item.key}
            type="button"
            role={item.checked === undefined ? "menuitem" : "menuitemradio"}
            aria-checked={item.checked}
            aria-label={name}
            className={className}
            onClick={() => pick(item)}
          >
            {content}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}

// The "more" button of a panel header: the rare actions of what the panel
// shows (report, block, edit) in one menu. A lone action is its own icon
// button, a menu of one row is a needless extra tap.
export function MoreMenuButton({ label, items }: { label: string; items: MenuItem[] }) {
  const menu = useMenu<HTMLSpanElement>();
  if (!items.length) return null;
  const only = items.length === 1 && items[0].icon && !items[0].href ? items[0] : null;
  if (only?.icon) {
    return (
      <IconButton icon={only.icon} label={only.label} tone={only.tone === "danger" ? "error" : undefined} onClick={only.run} />
    );
  }
  return (
    <span ref={menu.anchorRef} className="menu-anchor">
      <IconButton icon={mdiDotsHorizontal} label={label} onClick={menu.toggle} menu={{ expanded: menu.open }} />
      {menu.open ? <Menu anchor={menu.anchorRef} label={label} items={items} onClose={menu.close} /> : null}
    </span>
  );
}
