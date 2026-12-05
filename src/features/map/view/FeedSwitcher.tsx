import React, { useState } from "react";
import { Text, View } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { SHELL_COPY } from "../../../i18n/shellCopy";
import { UI_COPY } from "../../../i18n/copyUi";
import { IconButton } from "../../../ui/controls/IconButton";
import { Tabs } from "../../../ui/lists/Tabs";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space, type } from "../../../ui/tokens/webTokens";
import type { FeedChip } from "../hubPresentation";

export type FeedSwitcherProps = {
  chips: readonly FeedChip[];
  // The list shown when it is none of the feeds (a topic), with its way back.
  caption: string;
  // Over the list, the topic's line under its name (webapp feed-subtitle).
  subtitle?: string;
  language: AppLanguage;
  onSelect: (chipId: string) => void;
  onCloseTopic: () => void;
  // A list that is not one of the feeds and has no way back of its own (the
  // country view): its name in place of the feed names.
  title?: string;
};

export const FEED_SWITCHER_HEIGHT = 44;

// The feed names as compact text tabs, the same in the map state and over the
// list. A tap on any name, the current one too, calls onSelect: the feed
// starts over from its first card. The tapped name and its line show in a
// render of their own, one frame before the switch renders the feed.
export function FeedSwitcher({ chips, caption, language, onSelect, onCloseTopic, subtitle, title }: FeedSwitcherProps) {
  const { colors } = useUiTheme();
  const active = chips.find((chip) => chip.active)?.id ?? null;
  const [tap, setTap] = useState<{ chip: string; from: string } | null>(null);
  if (tap && tap.from !== active) setTap(null);
  const current = active && tap?.from === active ? tap.chip : active;
  const select = (chipId: string) => {
    if (active) setTap({ chip: chipId, from: active });
    requestAnimationFrame(() => onSelect(chipId));
  };
  if (title) {
    return (
      <View style={{ height: FEED_SWITCHER_HEIGHT, justifyContent: "center", paddingLeft: space[4] }}>
        <Text numberOfLines={1} style={[type.label, { color: colors.textPrimary }]}>
          {title}
        </Text>
      </View>
    );
  }
  if (!current) {
    return (
      <View style={{ height: FEED_SWITCHER_HEIGHT, flexDirection: "row", alignItems: "center", paddingLeft: space[1] }}>
        <IconButton icon="arrow-left" size={20} label={UI_COPY[language].uiBack} onPress={onCloseTopic} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[type.label, { color: colors.textPrimary }]}>
            {caption}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={[type.caption, { color: colors.textSecondary }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }
  return (
    <View style={{ height: FEED_SWITCHER_HEIGHT, paddingLeft: space[2] }}>
      <Tabs
        fit
        compact
        label={SHELL_COPY[language].feedSwitcher}
        tabs={chips.map((chip) => ({ key: chip.id, label: chip.title }))}
        current={current}
        onSelect={select}
      />
    </View>
  );
}
