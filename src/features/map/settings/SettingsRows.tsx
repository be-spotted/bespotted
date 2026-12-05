import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { SETTINGS_COPY } from "../../../i18n/settingsCopy";
import { Icon } from "../../../ui/controls/Icon";
import { FocusRing, PressLayer, usePressState } from "../../../ui/controls/pressState";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";

// webapp/src/features/settings/SettingsRows.tsx and styles/settings.css: a
// muted heading, then rows divided by 1px lines, edge to edge. No cards.
const ROW_MIN_HEIGHT = 56;
const TEXT_GAP = 2;
const CHEVRON = 20;
const DISABLED_OPACITY = 0.5;

export function SettingsGroup({ title, children }: React.PropsWithChildren<{ title?: string }>) {
  const { colors } = useUiTheme();
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
      {title ? (
        <Text
          accessibilityRole="header"
          style={[
            type.label,
            { paddingTop: space[5], paddingHorizontal: space[4], paddingBottom: space[1], color: colors.textSecondary },
          ]}
        >
          {title}
        </Text>
      ) : null}
      {React.Children.toArray(children)
        .filter(Boolean)
        .map((child, index) => (
          <View key={index} style={index > 0 ? { borderTopWidth: 1, borderTopColor: colors.border } : null}>
            {child}
          </View>
        ))}
    </View>
  );
}

function SettingsRowText({ title, description }: { title: React.ReactNode; description?: string }) {
  const { colors } = useUiTheme();
  return (
    <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, gap: TEXT_GAP }}>
      {typeof title === "string" ? (
        <Text style={[type.body, { fontWeight: "500", color: colors.textPrimary }]}>
          {title}
        </Text>
      ) : (
        title
      )}
      {description ? <SettingsNote>{description}</SettingsNote> : null}
    </View>
  );
}

// The control sits right of the label; when it does not fit, it goes under
// the label and starts at the left edge.
export function SettingsRow({
  title,
  description,
  control,
  children,
}: React.PropsWithChildren<{ title: React.ReactNode; description?: string; control?: React.ReactNode }>) {
  return (
    <View style={{ minHeight: ROW_MIN_HEIGHT, paddingVertical: space[3], paddingHorizontal: space[4], justifyContent: "center", gap: space[2] }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          rowGap: space[2],
          columnGap: space[3],
        }}
      >
        <SettingsRowText title={title} description={description} />
        {control ? <View style={{ flexShrink: 0 }}>{control}</View> : null}
      </View>
      {children}
    </View>
  );
}

// A row that opens another view (chevron) or acts at once (no chevron). The
// text wraps; the chevron never drops to a line of its own.
export function SettingsLinkRow({
  title,
  description,
  danger = false,
  chevron = true,
  disabled = false,
  onPress,
}: {
  title: string;
  description?: string;
  danger?: boolean;
  chevron?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colors } = useUiTheme();
  const press = usePressState();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: ROW_MIN_HEIGHT,
        paddingVertical: space[3],
        paddingHorizontal: space[4],
        flexDirection: "row",
        alignItems: "center",
        gap: space[3],
        opacity: disabled ? DISABLED_OPACITY : 1,
      }}
      {...press.handlers}
    >
      <PressLayer color={colors.surfaceHover} radius={0} press={press.layer} />
      <View style={{ flex: 1, minWidth: 0, gap: TEXT_GAP }}>
        <Text style={[type.body, { fontWeight: "500", color: danger ? colors.danger : colors.textPrimary }]}>{title}</Text>
        {description ? <SettingsNote>{description}</SettingsNote> : null}
      </View>
      {chevron ? <Icon name="chevron-right" size={CHEVRON} color={colors.textTertiary} /> : null}
      <FocusRing visible={press.focused} radius={radius.sm} inset />
    </Pressable>
  );
}

// A row's secondary line, or a status or error under it.
export function SettingsNote({
  children,
  tone = "muted",
  numberOfLines,
}: React.PropsWithChildren<{ tone?: "muted" | "error"; numberOfLines?: number }>) {
  const { colors } = useUiTheme();
  const error = tone === "error";
  return (
    <Text
      numberOfLines={numberOfLines}
      accessibilityRole={error ? "alert" : undefined}
      accessibilityLiveRegion={error ? "polite" : undefined}
      style={[type.caption, { color: error ? colors.danger : colors.textSecondary }]}
    >
      {children}
    </Text>
  );
}

// A long helper text: two lines, "More" shows the rest in place. Nothing is
// dropped, since consent texts must stay complete.
export function SettingsDetail({ language, text }: { language: AppLanguage; text: string }) {
  const { colors } = useUiTheme();
  const [open, setOpen] = useState(false);
  const copy = SETTINGS_COPY[language];
  return (
    <View style={{ alignItems: "flex-start" }}>
      <Text numberOfLines={open ? undefined : 2} style={[type.caption, { color: colors.textSecondary }]}>
        {text}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        hitSlop={{ top: space[4], bottom: space[4], left: space[2], right: space[4] }}
        onPress={() => setOpen((value) => !value)}
        style={{ marginTop: TEXT_GAP }}
      >
        <Text style={[type.caption, { fontWeight: "600", color: colors.accent }]}>{open ? copy.less : copy.more}</Text>
      </Pressable>
    </View>
  );
}
