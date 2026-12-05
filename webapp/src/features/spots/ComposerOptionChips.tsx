import { mdiCalendarAccountOutline, mdiClockOutline } from "@mdi/js";
import { createRef, Fragment, useCallback, useId, useState, type RefObject } from "react";

import {
  composerChips,
  type ComposerChip,
  type ComposerChipIcon,
  type ComposerOption,
} from "@shared/features/spots/composerChips";
import type { LifetimeChoice } from "@shared/features/spots/useLifetimeChoice";
import { COMPOSER_OPTION_COPY } from "@shared/i18n/composerOptionCopy";
import { useMinuteClock } from "@shared/lib/useMinuteClock";

import { Menu } from "../../ui/Menu";
import { MdiIcon } from "../../ui/MdiIcon";
import { StableLabel } from "../../ui/StableLabel";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { composerChipMenu } from "./composerChipMenus";

type ChipKey = ComposerChip["key"];
export type ChipAnchors = Record<ChipKey, RefObject<HTMLButtonElement | null>>;

const CHIP_ICONS: Record<ComposerChipIcon, string> = {
  "calendar-account-outline": mdiCalendarAccountOutline,
  "clock-outline": mdiClockOutline,
};

/** One stable ref per chip: its menu and its picker under the row hang on it. */
export function useChipAnchors(): ChipAnchors {
  const [anchors] = useState<ChipAnchors>(() => ({
    event: createRef(),
    lifetime: createRef(),
    visibility: createRef(),
    anonymous: createRef(),
    later: createRef(),
  }));
  return anchors;
}

// One row of chips under the text. A value chip opens a small menu under the
// finger with its choices, Anonymous flips. Event and Later show only their
// name, so all five fit two rows on a phone; their picked moment starts the
// helper line under the row. Nothing in the row moves or resizes when a value
// changes: each chip is as wide as its widest text, and an option that does
// not apply stays in place with the same outline and a tap brings its reason up.
export function ComposerOptionChips({
  anchors,
  canSchedule,
  ctx,
  lifetime,
}: {
  anchors: ChipAnchors;
  canSchedule: boolean;
  ctx: MapCtx;
  lifetime: LifetimeChoice;
}) {
  const reasonBase = useId();
  const { language, setComposerOption } = ctx;
  const now = useMinuteClock();
  const [menuOf, setMenuOf] = useState<ChipKey | null>(null);
  const chips = composerChips({ canSchedule, ctx, customEnd: lifetime.customEnd, now });
  const closeMenu = useCallback(
    (refocus: boolean) => {
      if (refocus && menuOf) anchors[menuOf].current?.focus();
      setMenuOf(null);
    },
    [anchors, menuOf],
  );
  const openPicker = (option: ComposerOption | null) => setComposerOption(option);

  return (
    <div
      className="option-chip-row composer-option-chips"
      role="group"
      aria-label={COMPOSER_OPTION_COPY[language].options}
    >
      {chips.map((chip) => {
        const menu = chip.disabledReason
          ? null
          : composerChipMenu({ canSchedule, chip, ctx, lifetime, now, openPicker });
        const open = menu !== null && menuOf === chip.key;
        const reasonId = chip.disabledReason ? `${reasonBase}-${chip.key}` : undefined;
        const onClick = () => {
          if (chip.disabledReason) {
            const line = document.querySelector<HTMLElement>(`[data-reason="${chip.key}"]`);
            line?.focus({ preventScroll: true });
            line?.scrollIntoView({ block: "nearest" });
            return;
          }
          if (menu) return setMenuOf(open ? null : chip.key);
          chip.onPress?.();
        };
        return (
          <Fragment key={chip.key}>
            <button
              ref={anchors[chip.key]}
              data-chip={chip.key}
              type="button"
              className={`option-chip composer-option-chip md-label-medium${chip.selected ? " active" : ""}`}
              aria-label={chip.label}
              aria-describedby={reasonId}
              title={chip.disabledReason}
              aria-haspopup={menu ? "menu" : undefined}
              aria-expanded={menu ? open : undefined}
              aria-pressed={chip.key === "anonymous" ? chip.selected : undefined}
              onClick={onClick}
            >
              {chip.icon ? (
                <span className="composer-chip-icon" aria-hidden="true">
                  <MdiIcon path={CHIP_ICONS[chip.icon]} size={18} />
                </span>
              ) : null}
              <StableLabel text={chip.text} alternatives={chip.alternatives} />
              {reasonId ? (
                <span id={reasonId} className="visually-hidden">
                  {chip.disabledReason}
                </span>
              ) : null}
            </button>
            {open ? (
              <Menu
                anchor={anchors[chip.key]}
                label={menu.label}
                items={menu.items}
                onClose={closeMenu}
                className="composer-chip-menu"
                align="start"
                follow
              />
            ) : null}
          </Fragment>
        );
      })}
    </div>
  );
}
