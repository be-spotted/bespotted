import { useEffect, useRef } from "react";

import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { SEARCH_INPUT_ID, closePanels } from "./NavRail";

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

const isBlocked = (c: MapCtx) =>
  c.composer ||
  c.placing ||
  c.legalOpen ||
  c.legalGateOpen ||
  c.authPromptOpen ||
  c.feedbackOpen ||
  c.profileEditorOpen ||
  !!document.querySelector('[aria-modal="true"]');

// Posts of whichever panel is on top: the last open sheet, else the feed. A
// collapsed phone feed has its rows clipped, so it has nothing to move through.
const visiblePosts = (c: MapCtx) => {
  const sheets = document.querySelectorAll(".sheet-layer");
  const feedCollapsed = !c.wide && c.feedSheetLevel === "peek";
  if (!sheets.length && feedCollapsed) return [];
  const root = sheets.length ? sheets[sheets.length - 1] : document.querySelector(".feed-content");
  if (!root) return [];
  return [...root.querySelectorAll<HTMLElement>(".post-open")].filter((post) => post.offsetParent !== null);
};

const movePostFocus = (c: MapCtx, step: 1 | -1) => {
  const posts = visiblePosts(c);
  if (!posts.length) return;
  const currentRow = document.activeElement?.closest(".post-row");
  const current = posts.findIndex((post) => post.closest(".post-row") === currentRow);
  const next = posts[current < 0 ? 0 : Math.min(posts.length - 1, Math.max(0, current + step))];
  next.focus();
  next.closest(".post-row")?.scrollIntoView({ block: "nearest" });
};

// Keys from docs/UI_GUIDELINES.md "Keyboard (web)". Escape is useEscapeChain,
// and Enter on a focused post is handled by the post row.
export function useKeyboardShortcuts(c: MapCtx) {
  const ctxRef = useRef(c);
  ctxRef.current = c;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!["/", "n", "j", "k"].includes(event.key)) return;
      if (isTyping(event.target) || isBlocked(ctxRef.current)) return;
      event.preventDefault();
      if (event.key === "/") document.getElementById(SEARCH_INPUT_ID)?.focus();
      if (event.key === "j") movePostFocus(ctxRef.current, 1);
      if (event.key === "k") movePostFocus(ctxRef.current, -1);
      if (event.key === "n" && !event.repeat && !ctxRef.current.readOnlyGuest) {
        closePanels(ctxRef.current);
        ctxRef.current.startPlacing();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
