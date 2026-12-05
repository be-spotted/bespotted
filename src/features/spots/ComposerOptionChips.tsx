import React, { createRef, useState, type RefObject } from "react";
import { Keyboard, Pressable, View } from "react-native";

import { COMPOSER_OPTION_COPY } from "../../i18n/composerOptionCopy";
import { Icon } from "../../ui/controls/Icon";
import { FocusRing, PressLayer, usePressState } from "../../ui/controls/pressState";
import { StableLabel } from "../../ui/controls/StableLabel";
import { Menu, type MenuItem } from "../../ui/overlays/Menu";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { nativeTargetMin, radius, space } from "../../ui/tokens/webTokens";
import { composerChipMenu, type ChipMenu } from "./composerChipMenus";
import { composerChips, type ComposerChip, type ComposerChipState, type ComposerOption } from "./composerChips";
import type { LifetimeChoice } from "./useLifetimeChoice";

export type ChipKey = ComposerChip["key"];
export type ChipAnchors = Record<ChipKey, RefObject<View | null>>;

// webapp composer.css .composer-option-chip: 36 tall, 12 on both sides, an
// 18 icon 6 from the text, md-label-medium text.
const HEIGHT = 36;
const LABEL = { fontSize: 12, lineHeight: 16, fontWeight: "500" } as const;
const SIDE = 12;
const ICON_SIZE = 18;
const ICON_GAP = 6;
const HIT = (nativeTargetMin - HEIGHT) / 2;

/** One stable ref per chip: its menu hangs on it and a publish error can point at it. */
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

const menuItems = (menu: ChipMenu): MenuItem[] =>
  menu.rows.map(({ key, label, checked, divided, pick }) => ({ key, label, checked, divided, onPress: pick }));

function OptionChipButton({
  anchor,
  chip,
  hint,
  open,
  onPress,
}: {
  anchor: RefObject<View | null>;
  chip: ComposerChip;
  hint: string | undefined;
  /** Whether its menu is open; undefined for a chip without a menu. */
  open: boolean | undefined;
  onPress: () => void;
}) {
  const { colors } = useUiTheme();
  const press = usePressState();
  const on = chip.selected;
  const text = on ? colors.onAccent : colors.textPrimary;
  return (
    <Pressable
      ref={anchor}
      accessibilityRole="button"
      accessibilityLabel={chip.label}
      accessibilityHint={hint}
      accessibilityState={{
        expanded: open,
        selected: chip.key === "anonymous" ? on : undefined,
      }}
      hitSlop={{ top: HIT, bottom: HIT }}
      onPress={onPress}
      style={{
        height: HEIGHT,
        paddingHorizontal: SIDE,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: on ? colors.accent : colors.borderStrong,
        backgroundColor: on ? colors.accent : "transparent",
        flexDirection: "row",
        alignItems: "center",
        gap: ICON_GAP,
      }}
      {...press.handlers}
    >
      {on ? null : <PressLayer color={colors.surfaceHover} radius={radius.pill} press={press.layer} />}
      {chip.icon ? <Icon name={chip.icon} size={ICON_SIZE} color={text} /> : null}
      <StableLabel align="start" text={chip.text} alternatives={chip.alternatives} style={[LABEL, { color: text }]} />
      <FocusRing visible={press.focused} radius={radius.pill} />
    </Pressable>
  );
}

// webapp ComposerOptionChips: one row of chips under the text, always the
// same chips in the same order. A value chip opens a small menu on the chip
// with its choices, Anonymous flips; nothing in the row moves or resizes. A
// chip that does not apply keeps its outline, and a tap brings its reason
// line up (onShowReason). A tap with the keyboard up puts the keyboard down
// first; the menu follows the chip while the form settles.
export function ComposerOptionChips({
  anchors,
  canSchedule,
  ctx,
  lifetime,
  now,
  onShowReason,
}: {
  anchors: ChipAnchors;
  canSchedule: boolean;
  ctx: ComposerChipState;
  lifetime: LifetimeChoice;
  now: number;
  onShowReason: (chip: ChipKey, reason: string) => void;
}) {
  const copy = COMPOSER_OPTION_COPY[ctx.language];
  const [menuOf, setMenuOf] = useState<ChipKey | null>(null);
  const chips = composerChips({ canSchedule, ctx, customEnd: lifetime.customEnd, now });
  const openPicker = (option: ComposerOption | null) => ctx.setComposerOption(option);

  return (
    <View accessibilityLabel={copy.options} style={{ flexDirection: "row", flexWrap: "wrap", gap: space[2] }}>
      {chips.map((chip) => {
        const { disabledReason } = chip;
        const menu = disabledReason ? null : composerChipMenu({ canSchedule, chip, ctx, lifetime, now, openPicker });
        const open = menu !== null && menuOf === chip.key;
        return (
          <React.Fragment key={chip.key}>
            <OptionChipButton
              anchor={anchors[chip.key]}
              chip={chip}
              hint={disabledReason ?? (menu ? copy.opensMenu : undefined)}
              open={menu ? open : undefined}
              onPress={() => {
                if (disabledReason) return onShowReason(chip.key, disabledReason);
                if (!menu) return chip.onPress?.();
                Keyboard.dismiss();
                setMenuOf(open ? null : chip.key);
              }}
            />
            {open ? (
              <Menu
                anchor={anchors[chip.key]}
                label={menu.label}
                items={menuItems(menu)}
                onClose={() => setMenuOf(null)}
                align="start"
                follow
              />
            ) : null}
          </React.Fragment>
        );
      })}
    </View>
  );
}
