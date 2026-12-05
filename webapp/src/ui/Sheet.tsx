import React, { useEffect, useLayoutEffect, useRef } from "react";
import { mdiArrowLeft, mdiClose } from "@mdi/js";

import { SHEET_NAV_COPY } from "@shared/i18n/sheetNavCopy";

import { IconButton } from "./controls";
import { focusIsFree } from "./focusRestore";
import { enterLayer, leaveLayer } from "./sheetGrow";
import { watchSheetPull } from "./sheetPull";

function afterNextPaint(run: () => void) {
  let timer = 0;
  const frame = requestAnimationFrame(() => {
    timer = window.setTimeout(run, 0);
  });
  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
}

// A full-screen layer on phones and a docked side panel on wide screens.
// Back/Escape handling lives in the map controller, like the Android back
// button chain in the app, so this only owns layout and focus.
export function Sheet({
  label,
  className,
  children,
  modal = false,
  style,
  onPullBack,
}: React.PropsWithChildren<{
  label: string;
  className?: string;
  modal?: boolean;
  style?: React.CSSProperties;
  // On a phone a finger can pull this screen down, back into what opened it.
  onPullBack?: () => void;
}>) {
  const ref = useRef<HTMLDivElement>(null);
  const pullBack = useRef(onPullBack);
  pullBack.current = onPullBack;
  const pulls = !!onPullBack;

  // On a phone it grows out of what was tapped and shrinks back into it.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    enterLayer(node);
    return () => leaveLayer(node);
  }, []);

  useEffect(() => {
    const node = ref.current;
    if (node && pulls) return watchSheetPull(node, () => pullBack.current?.());
  }, [pulls]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    // Focus moves right after the sheet or the feed has painted: focusing
    // earlier made the browser lay out the page inside the tap, before the
    // first frame. No scroll either, so the list stays where it was.
    const cancelOpen = afterNextPaint(() => {
      if (node && !node.contains(document.activeElement)) node.focus({ preventScroll: true });
    });
    return () => {
      cancelOpen();
      afterNextPaint(() => {
        if (!focusIsFree(document.activeElement, document.body, node)) return;
        if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
      });
    };
  }, []);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal={modal || undefined}
      aria-label={label}
      tabIndex={-1}
      className={`sheet-layer${modal ? " sheet-modal" : ""}${className ? ` ${className}` : ""}`}
      style={style}
    >
      {children}
    </div>
  );
}

export type SheetNav = {
  // back: every view (a post, a profile, a panel from the rail or the avatar
  // menu); it returns to what it was opened from, at least the map and feed.
  // close: only a task that cancels (the composer, profile editing).
  kind: "back" | "close";
  language: "pl" | "en";
  onClick: () => void;
  disabled?: boolean;
};

// A panel's top row: back or close on the left, the title (with an optional
// muted line under it) or a custom block in its place, actions on the right.
export function SheetHeader({
  nav,
  title,
  subtitle,
  titleRef,
  titleId,
  center,
  children,
  bordered = true,
}: React.PropsWithChildren<{
  nav?: SheetNav;
  title?: string;
  subtitle?: React.ReactNode;
  titleRef?: React.Ref<HTMLHeadingElement>;
  titleId?: string;
  center?: React.ReactNode;
  bordered?: boolean;
}>) {
  return (
    <div className={`sheet-header${bordered ? " bordered" : ""}`}>
      {nav ? (
        <IconButton
          icon={nav.kind === "back" ? mdiArrowLeft : mdiClose}
          label={SHEET_NAV_COPY[nav.language][nav.kind]}
          disabled={nav.disabled}
          onClick={nav.onClick}
        />
      ) : null}
      {title !== undefined ? (
        <div className="sheet-header-title">
          <h2 id={titleId} ref={titleRef} tabIndex={titleRef ? -1 : undefined} className="sheet-header-heading one-line">
            {title}
          </h2>
          {subtitle ? <span className="sheet-header-subtitle one-line">{subtitle}</span> : null}
        </div>
      ) : (
        center
      )}
      {children}
    </div>
  );
}
