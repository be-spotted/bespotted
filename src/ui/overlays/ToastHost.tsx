import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform, Pressable, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useEnter } from "../motion/useEnter";
import { useUiTheme } from "../theme/UiTheme";
import { elevation, radius, space, type } from "../tokens/webTokens";
import { TOAST_PLACEMENT, toastAnchor, toastShown, type ToastAnchor } from "./toastAnchor";
import {
  classifyToast,
  currentToast,
  dismissToast,
  enqueueToast,
  toastShowMs,
  type ToastClassifier,
  type ToastItem,
  type ToastTone,
} from "./toastQueue";

// webapp/src/ui/Toast.tsx and the phone rules of styles/layout.css; where it
// sits is the screen's `toastAnchor`.
const COMPOSER_RIGHT = 56;
const TOAST = { maxWidth: 400, minHeight: 44, errorEdge: 3, errorInset: 10, textPaddingY: 10, actionHeight: 36 } as const;
const ENTER = { ms: 180, rise: 8 } as const;

// The queue a screen owns. `classify` is the web's toastKind (errors and the
// texts the screen already shows), plugged in by the caller.
export function useToastQueue(classify?: ToastClassifier) {
  const [items, setItems] = useState<readonly ToastItem[]>([]);
  const nextId = useRef(1);
  const show = useCallback(
    (text: string, options?: { tone?: ToastTone; action?: ToastItem["action"] }) => {
      const tone = classifyToast(text, classify, options?.tone);
      if (tone === "redundant") return;
      setItems((queue) => enqueueToast(queue, { id: nextId.current++, text, tone, action: options?.action }));
    },
    [classify],
  );
  const done = useCallback((id: number) => setItems((queue) => dismissToast(queue, id)), []);
  return { items, show, done };
}

const anchoredStyle = (anchor: ToastAnchor, insets: { top: number; bottom: number }) =>
  anchor.kind === "cards"
    ? { bottom: anchor.cardsTop + TOAST_PLACEMENT.cardsGap, right: TOAST_PLACEMENT.cardsRight }
    : anchor.kind === "composer"
      ? { top: insets.top + TOAST_PLACEMENT.composerTop, right: COMPOSER_RIGHT }
      : { bottom: insets.bottom + TOAST_PLACEMENT.listBottom, right: space[4] };

export function ToastHost({
  items,
  onDone,
  placement = "anchored",
}: {
  items: readonly ToastItem[];
  onDone: (id: number) => void;
  placement?: "anchored" | "inline";
}) {
  const insets = useSafeAreaInsets();
  const anchor = useSyncExternalStore(toastAnchor.subscribe, toastAnchor.get);
  const current = currentToast(items);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    const showMs = current ? toastShowMs(current.text) : null;
    if (!current || held || showMs === null) return;
    const timer = setTimeout(() => onDone(current.id), showMs);
    return () => clearTimeout(timer);
  }, [current, held, onDone]);

  useEffect(() => {
    setHeld(false);
    if (current && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(current.text);
  }, [current]);

  const shown = !!current && placement === "anchored";
  useEffect(() => {
    toastShown.set(shown);
    return () => toastShown.set(false);
  }, [shown]);

  return (
    <View
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
      style={
        placement === "inline"
          ? { alignItems: "center" }
          : [{ position: "absolute", left: space[4], alignItems: "center", zIndex: 1000 }, anchoredStyle(anchor, insets)]
      }
    >
      {current ? <Toast key={current.id} item={current} onDone={onDone} onHold={setHeld} /> : null}
    </View>
  );
}

function Toast({ item, onDone, onHold }: { item: ToastItem; onDone: (id: number) => void; onHold: (held: boolean) => void }) {
  const { colors } = useUiTheme();
  const enter = useEnter(ENTER);
  return (
    <Animated.View
      style={[
        {
          maxWidth: TOAST.maxWidth,
          minHeight: TOAST.minHeight,
          flexDirection: "row",
          alignItems: "center",
          gap: space[2],
          paddingLeft: space[4],
          paddingRight: item.action ? space[2] : space[4],
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.borderStrong,
          backgroundColor: colors.surfaceRaised,
          boxShadow: elevation.toast,
          overflow: "hidden",
        },
        enter,
      ]}
    >
      {item.tone === "error" ? (
        <View
          style={{
            alignSelf: "stretch",
            width: TOAST.errorEdge,
            marginVertical: TOAST.errorInset,
            marginLeft: -6,
            borderRadius: radius.pill,
            backgroundColor: colors.danger,
          }}
        />
      ) : null}
      <Pressable
        accessibilityRole="text"
        style={{ flexShrink: 1, minWidth: 0 }}
        onPressIn={() => onHold(true)}
        onPressOut={() => onHold(false)}
        onPress={() => onDone(item.id)}
      >
        <Text style={[type.body, { color: colors.textPrimary, paddingVertical: TOAST.textPaddingY }]}>
          {item.text}
        </Text>
      </Pressable>
      {item.action ? (
        <Pressable
          accessibilityRole="button"
          onPressIn={() => onHold(true)}
          onPressOut={() => onHold(false)}
          onPress={() => {
            item.action?.onPress();
            onDone(item.id);
          }}
          style={({ pressed }) => ({
            minHeight: TOAST.actionHeight,
            paddingHorizontal: space[3],
            borderRadius: radius.pill,
            justifyContent: "center",
            backgroundColor: pressed ? colors.surfaceHover : "transparent",
          })}
        >
          <Text style={[type.body, { fontWeight: "700", color: colors.accent }]}>{item.action.label}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}
