import React, { useEffect, useRef } from "react";
import { mdiChevronLeft } from "@mdi/js";

import type { AppLanguage } from "@shared/app/types";
import { SHELL_COPY } from "@shared/i18n/shellCopy";
import { MdiIcon } from "../../ui/MdiIcon";
import type { PanelWidth } from "./usePanelWidth";

const KEY_STEP = 32;

// Drag handle on the left edge of the right panel, plus a button that
// toggles between the default and an expanded width.
export function PanelResizer({
  panel,
  language,
  onDragChange,
  onToggle,
}: {
  panel: PanelWidth;
  language: AppLanguage;
  onDragChange: (dragging: boolean) => void;
  onToggle: () => void;
}) {
  const copy = SHELL_COPY[language];
  const drag = useRef<{ pointerId: number; startX: number; startWidth: number; moved: boolean } | null>(null);
  const resized = useRef(false);

  useEffect(() => () => onDragChange(false), [onDragChange]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startWidth: panel.width, moved: false };
    onDragChange(true);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    state.moved = true;
    panel.resize(state.startWidth + state.startX - event.clientX);
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    onDragChange(false);
    if (state.moved) panel.commit();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowLeft" ? KEY_STEP : event.key === "ArrowRight" ? -KEY_STEP : 0;
    if (step) {
      event.preventDefault();
      resized.current = true;
      panel.resize(panel.width + step);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      resized.current = true;
      panel.resize(event.key === "Home" ? panel.min : panel.max);
    } else if (event.key === "Enter") {
      event.preventDefault();
      onToggle();
    }
  };

  const toggleLabel = panel.expanded ? copy.collapsePanel : copy.expandPanel;

  return (
    <div className="panel-resizer">
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={copy.resizePanel}
        aria-valuemin={panel.min}
        aria-valuemax={panel.max}
        aria-valuenow={panel.width}
        tabIndex={0}
        title={copy.resizePanel}
        className="panel-resizer-handle"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
        onKeyDown={onKeyDown}
        onKeyUp={() => {
          if (!resized.current) return;
          resized.current = false;
          panel.commit();
        }}
        onDoubleClick={panel.reset}
      />
      {panel.canExpand ? (
        <button
          type="button"
          className={`panel-resizer-toggle${panel.expanded ? " expanded" : ""}`}
          aria-label={toggleLabel}
          title={toggleLabel}
          onClick={onToggle}
        >
          <MdiIcon path={mdiChevronLeft} size={20} />
        </button>
      ) : null}
    </div>
  );
}
