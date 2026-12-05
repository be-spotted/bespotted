import { useState, type CSSProperties, type FocusEvent } from "react";

import { useKeyboardInset } from "../../ui/useKeyboardInset";
import { COMPOSER_LEVELS } from "../map/controller/useComposerStops";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { settleSheetLevel } from "@shared/features/map/feed/sheetStops";
import { useSheetDrag } from "../map/useFeedDrag";

const isTextField = (target: EventTarget) =>
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLInputElement && !["checkbox", "radio", "button"].includes(target.type));

// Height, drag and keyboard handling of the phone composer sheet. Typing
// raises it to full so the soft keyboard leaves the publish button visible,
// and so does an opened calendar, which is taller than the sheet's middle stop.
export function useComposerSheetFrame(ctx: MapCtx) {
  const { composerDocked, composerLevel, composerStops, setComposerLevel } = ctx;
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const keyboard = useKeyboardInset(composerDocked);
  const height = Math.min(dragHeight ?? composerStops[composerLevel], composerStops.full - keyboard);
  const drag = useSheetDrag({
    height,
    min: composerStops.peek,
    max: composerStops.full,
    onHeight: setDragHeight,
    onDragging: setDragging,
    onSettle: (released, velocityY) => {
      setDragHeight(null);
      setComposerLevel(settleSheetLevel(released, velocityY, composerStops, COMPOSER_LEVELS));
    },
  });
  const onFocus = (event: FocusEvent) => {
    const picker = event.target instanceof Element && !!event.target.closest(".date-time-panel");
    if (composerDocked && (isTextField(event.target) || picker)) setComposerLevel("full");
  };
  const style = composerDocked
    ? ({ height, bottom: keyboard, "--keyboard-inset": `${keyboard}px` } as CSSProperties)
    : undefined;
  return {
    docked: composerDocked,
    drag,
    dragging,
    onFocus,
    peek: composerDocked && composerLevel === "peek",
    style,
  };
}
