import { useRef } from "react";
import type { KeyboardEvent } from "react";

import { feedChips } from "@shared/features/map/hubPresentation";
import { SHELL_COPY } from "@shared/i18n/shellCopy";

import type { MapCtx } from "./controller/useTrustPanelsWeb";

// Wide screens: the feeds as filter pills floating over the map, under the
// search pill (docs/UI_GUIDELINES.md: over the map pills, inside a panel or
// sheet underline tabs). One choice; the arrow keys move and select.
export function CategoryChips({ ctx }: { ctx: MapCtx }) {
  const pills = useRef<(HTMLButtonElement | null)[]>([]);
  if (!ctx.wide || ctx.placing || ctx.composer) return null;
  const chips = feedChips(ctx.primaryFeedHubs, ctx);
  if (!chips.length) return null;
  const activeIndex = chips.findIndex((chip) => chip.active);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const from = pills.current.findIndex((pill) => pill === document.activeElement);
    const next = (Math.max(from, 0) + step + chips.length) % chips.length;
    pills.current[next]?.focus();
    ctx.selectFeedChip(chips[next].id);
  };
  return (
    <div
      className="category-chips"
      role="radiogroup"
      aria-label={SHELL_COPY[ctx.language].categories}
      onKeyDown={onKeyDown}
    >
      {chips.map((chip, index) => (
        <button
          key={chip.id}
          ref={(node) => {
            pills.current[index] = node;
          }}
          type="button"
          role="radio"
          aria-checked={chip.active}
          tabIndex={index === (activeIndex < 0 ? 0 : activeIndex) ? 0 : -1}
          title={chip.subtitle}
          className={`map-pill${chip.active ? " active" : ""}`}
          onClick={() => ctx.selectFeedChip(chip.id)}
        >
          {chip.title}
        </button>
      ))}
    </div>
  );
}
