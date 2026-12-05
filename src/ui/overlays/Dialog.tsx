import React, { useEffect, useRef } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "../controls/Button";
import { useEnter } from "../motion/useEnter";
import { useUiTheme } from "../theme/UiTheme";
import { elevation, radius, space, type } from "../tokens/webTokens";
import { FullWindowModal } from "./FullWindowModal";

export type DialogAction = {
  label: string;
  onPress: () => void;
  danger?: boolean;
  loading?: boolean;
  disabled?: boolean;
};

// webapp/src/ui/Dialog.tsx and styles/dialogs.css. On a phone the dialog is a
// sheet on the bottom edge, in thumb reach; from 900dp it is a centred 400dp
// card. It enters with opacity and an 8dp rise in 180ms.
const WIDE_MIN = 900;
const CARD_MAX_WIDTH = 400;
const ENTER = { ms: 180, rise: 8 } as const;
const PHONE_MAX_HEIGHT = 0.92;

export function Dialog({
  title,
  children,
  primary,
  secondary,
  tertiary,
  equalActions = false,
  onClose,
  docked = false,
  role = "dialog",
}: React.PropsWithChildren<{
  title: string;
  primary?: DialogAction;
  secondary?: DialogAction;
  // A second quiet way out, as a text button before the secondary ("Zgłoś bez konta").
  tertiary?: DialogAction;
  equalActions?: boolean;
  onClose?: () => void;
  docked?: boolean;
  role?: "dialog" | "alertdialog";
}>) {
  const { colors } = useUiTheme();
  const window = useSafeAreaFrame();
  const wide = window.width >= WIDE_MIN && !docked;
  const scrim = useEnter({ ms: ENTER.ms });
  const card = (
    <DialogCard title={title} primary={primary} secondary={secondary} tertiary={tertiary} equalActions={equalActions} docked={docked} role={role} wide={wide}>
      {children}
    </DialogCard>
  );

  if (docked) return card;
  return (
    <FullWindowModal onRequestClose={() => onClose?.()}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, scrim]}>
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={StyleSheet.absoluteFill}
          onPress={() => onClose?.()}
        />
      </Animated.View>
      {/* A field in the dialog (a report's details) stays above the keyboard. */}
      <KeyboardLift wide={wide}>{card}</KeyboardLift>
    </FullWindowModal>
  );
}

// Inside the modal, so the insets are the modal window's (FullWindowModal).
function DialogCard({
  title,
  children,
  primary,
  secondary,
  tertiary,
  equalActions,
  docked,
  role,
  wide,
}: React.PropsWithChildren<{
  title: string;
  primary?: DialogAction;
  secondary?: DialogAction;
  tertiary?: DialogAction;
  equalActions: boolean;
  docked: boolean;
  role: "dialog" | "alertdialog";
  wide: boolean;
}>) {
  const { colors } = useUiTheme();
  const insets = useSafeAreaInsets();
  const window = useSafeAreaFrame();
  const titleRef = useRef<Text>(null);
  const rise = useEnter({ ms: ENTER.ms, rise: ENTER.rise });

  // The title takes the screen reader's focus, never an action, so nothing
  // confirms a deletion by accident.
  useEffect(() => {
    if (docked || !titleRef.current) return;
    AccessibilityInfo.sendAccessibilityEvent(titleRef.current, "focus");
  }, [docked]);

  const actions =
    primary || secondary || tertiary ? (
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: space[2] }}>
        {tertiary ? <DialogButton action={tertiary} mode="text" equal={false} /> : null}
        {secondary ? <DialogButton action={secondary} mode={equalActions ? "outlined" : "text"} equal={equalActions} /> : null}
        {primary ? <DialogButton action={primary} mode={equalActions ? "outlined" : "contained"} equal={equalActions} /> : null}
      </View>
    ) : null;

  const bottomEdge = !wide;
  return (
    <Animated.View
      accessibilityRole={role === "alertdialog" ? "alert" : undefined}
      accessibilityViewIsModal={!docked}
      style={[
        {
          width: "100%",
          maxWidth: wide ? CARD_MAX_WIDTH : undefined,
          maxHeight: wide ? window.height - space[6] : window.height * PHONE_MAX_HEIGHT,
          borderRadius: radius.sheet,
          borderBottomLeftRadius: bottomEdge ? 0 : radius.sheet,
          borderBottomRightRadius: bottomEdge ? 0 : radius.sheet,
          borderWidth: 1,
          borderBottomWidth: bottomEdge ? 0 : 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceRaised,
          boxShadow: elevation.dialog,
          overflow: "hidden",
          flexShrink: 1,
        },
        docked ? { position: "absolute", left: 0, right: 0, bottom: 0 } : null,
        rise,
      ]}
    >
      <ScrollView
        bounces={false}
        contentContainerStyle={{
          gap: docked ? space[2] : space[3],
          paddingTop: docked ? space[4] : space[5],
          paddingHorizontal: docked ? space[4] : space[5],
          paddingBottom: space[4] + (bottomEdge ? insets.bottom : 0),
        }}
      >
        <Text
          ref={titleRef}
          accessibilityRole="header"
          style={[docked ? type.section : type.title, { color: colors.textPrimary }]}
        >
          {title}
        </Text>
        {children ? <View style={{ gap: space[3] }}>{children}</View> : null}
        {actions}
      </ScrollView>
    </Animated.View>
  );
}

function DialogButton({ action, mode, equal }: { action: DialogAction; mode: "contained" | "outlined" | "text"; equal: boolean }) {
  return (
    <Button
      mode={mode}
      label={action.label}
      danger={action.danger}
      loading={action.loading}
      disabled={action.disabled}
      onPress={action.onPress}
      style={equal ? { flexGrow: 1, flexBasis: 0 } : undefined}
    />
  );
}

// A dialog's line or two of plain text.
export function DialogText({ children, note = false }: React.PropsWithChildren<{ note?: boolean }>) {
  const { colors } = useUiTheme();
  return (
    <Text style={[note ? type.caption : type.body, { color: note ? colors.textTertiary : colors.textSecondary }]}>
      {children}
    </Text>
  );
}

// More than two choices (a report reason) are ListRow rows, edge to edge.
export function DialogList({ children }: React.PropsWithChildren) {
  const { colors } = useUiTheme();
  return (
    <View style={{ marginHorizontal: -space[5], borderTopWidth: 1, borderTopColor: colors.border }}>{children}</View>
  );
}

// The modal is its own window, which Android does not resize for the
// keyboard; the keyboard's height lifts the card instead. KeyboardAvoidingView
// measured this window against the app's and lifted it too far.
function KeyboardLift({ wide, children }: React.PropsWithChildren<{ wide: boolean }>) {
  const { height } = useReanimatedKeyboardAnimation();
  const insets = useSafeAreaInsets();
  const lift = useAnimatedStyle(() => ({ paddingBottom: (wide ? space[4] : 0) - height.value }));
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[{ flex: 1, alignItems: "center", justifyContent: wide ? "center" : "flex-end", padding: wide ? space[4] : 0, paddingTop: insets.top + (wide ? space[4] : space[2]) }, lift]}
    >
      {children}
    </Animated.View>
  );
}
