import React from "react";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../../../ui/controls/Icon";
import { FocusRing, usePressState } from "../../../ui/controls/pressState";
import { Menu, useMenu } from "../../../ui/overlays/Menu";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { nativeTargetMin, radius, space, type } from "../../../ui/tokens/webTokens";

const MARK = 18;

// webapp/src/features/settings/SettingsPreferences.tsx LanguageRow and
// settings.css .settings-value: the current value as plain text with a small
// up-down mark, no box, at the row's right end. It opens the shared Menu with
// a check on the current one.
export function SettingsValueMenu<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ id: T; label: string }>;
  onChange: (id: T) => void;
}) {
  const { colors } = useUiTheme();
  const menu = useMenu();
  const press = usePressState();
  const current = options.find((option) => option.id === value)?.label ?? "";
  return (
    <View ref={menu.anchorRef} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current}`}
        accessibilityState={{ expanded: menu.open }}
        onPress={menu.toggle}
        style={{ minHeight: nativeTargetMin, flexDirection: "row", alignItems: "center", gap: space[1], paddingLeft: space[2] }}
        {...press.handlers}
      >
        {({ pressed }) => (
          <>
            <Text style={[type.body, { color: pressed ? colors.textPrimary : colors.textSecondary }]}>{current}</Text>
            <Icon name="unfold-more-horizontal" size={MARK} color={colors.textTertiary} />
            <FocusRing visible={press.focused} radius={radius.sm} />
          </>
        )}
      </Pressable>
      {menu.open ? (
        <Menu
          anchor={menu.anchorRef}
          label={label}
          items={options.map((option) => ({
            key: option.id,
            label: option.label,
            checked: option.id === value,
            onPress: () => onChange(option.id),
          }))}
          onClose={menu.close}
        />
      ) : null}
    </View>
  );
}
