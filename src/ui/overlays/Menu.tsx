import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaFrame } from "react-native-safe-area-context";

import { IconButton } from "../controls/IconButton";
import { usePopGrow } from "../motion/usePopGrow";
import { useUiTheme, type UiTheme } from "../theme/UiTheme";
import { elevation, radius, space } from "../tokens/webTokens";
import { MENU_GAP, menuPosition } from "./menuPosition";
import { AnchoredModal } from "./FullWindowModal";
import { boxOfView, markRoundViewOrigin, type OriginBox } from "../motion/tapOrigin";
import { useAnchorBox } from "./useAnchorBox";
import { MenuRows, type MenuItem } from "./MenuRows";

export type { MenuItem } from "./MenuRows";

const MENU_MIN_WIDTH = 200;
// menu.css .menu max-width: calc(100vw - 16px).
const WINDOW_MARGIN = 16;

const menuFrame = (colors: UiTheme["colors"], windowWidth: number, minWidth: number, shadow: string) => ({
  minWidth: Math.min(minWidth, windowWidth - WINDOW_MARGIN),
  maxWidth: windowWidth - WINDOW_MARGIN,
  paddingVertical: space[1],
  borderWidth: 1,
  borderColor: colors.border,
  borderRadius: radius.md,
  backgroundColor: colors.surfaceRaised,
  boxShadow: shadow,
});

// The row is gone once tapped: what it opens grows out of the menu's button.
const picked = (anchor: React.RefObject<View | null>, onClose: () => void) => () => {
  markRoundViewOrigin(anchor);
  onClose();
};

// Open state of one menu and the view it hangs from.
export function useMenu() {
  const anchorRef = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  return { anchorRef, open, toggle, close };
}

// webapp/src/ui/Menu.tsx: the one popup menu, under its button (above it near
// the bottom edge), aligned to its end (default) or start. Back or a tap
// outside closes it; a picked row closes it first, so a dialog the row opens
// is on top. With `follow` it stays with its button while the keyboard goes
// down and the form settles (useAnchorBox). Screen readers start on the
// checked row of a single-choice menu. It grows out of the middle of its
// button (usePopGrow). `minWidth` and `shadow` are for a menu that lies on
// the map, like the account menu (shell.css .account-menu).
export function Menu({
  anchor,
  label,
  items,
  onClose,
  align = "end",
  follow = false,
  minWidth = MENU_MIN_WIDTH,
  shadow = elevation.menu,
}: {
  anchor: React.RefObject<View | null>;
  label: string;
  items: readonly MenuItem[];
  onClose: () => void;
  align?: "start" | "end";
  follow?: boolean;
  minWidth?: number;
  shadow?: string;
}) {
  const { colors } = useUiTheme();
  const window = useSafeAreaFrame();
  const anchorBox = useAnchorBox(anchor, follow);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const checkedRef = useRef<View>(null);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((current) => (current && current.width === width && current.height === height ? current : { width, height }));
  };
  const position = anchorBox && size ? menuPosition(anchorBox, size, window, align) : null;
  const placed = position !== null;
  const grow = usePopGrow(placed);
  const origin =
    anchorBox && position
      ? [anchorBox.x + anchorBox.width / 2 - position.left, anchorBox.y + anchorBox.height / 2 - position.top, 0]
      : undefined;
  useEffect(() => {
    if (placed && checkedRef.current) AccessibilityInfo.sendAccessibilityEvent(checkedRef.current, "focus");
  }, [placed]);

  return (
    <AnchoredModal onRequestClose={onClose}>
      <Pressable
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={StyleSheet.absoluteFill}
        onPress={onClose}
      />
      <Animated.View
        accessibilityRole="menu"
        accessibilityLabel={label}
        accessibilityViewIsModal
        onLayout={onLayout}
        style={[
          { position: "absolute", top: position?.top ?? 0, left: position?.left ?? 0, transformOrigin: origin },
          menuFrame(colors, window.width, minWidth, shadow),
          grow,
        ]}
      >
        <MenuRows items={items} onPicked={picked(anchor, onClose)} checkedRef={checkedRef} />
      </Animated.View>
    </AnchoredModal>
  );
}

// The menu of a button at the top of the screen (the account menu), drawn in
// the app's own window from its first render: no window of its own to make,
// and the button's box is read at once, so the menu needs no render to
// measure itself. It opens under the button with its right edge on the
// button's, and grows out of the button's middle (its pivot, measured from
// the menu's top right corner). A tap outside closes it; Back is the
// screen's, which holds the menu as one of its layers.
export function WindowMenu({
  anchor,
  open,
  label,
  items,
  onClose,
  minWidth = MENU_MIN_WIDTH,
  shadow = elevation.menu,
}: {
  anchor: React.RefObject<View | null>;
  // Closed, the menu stays built but hidden, so the next open only shows it.
  open: boolean;
  label: string;
  items: readonly MenuItem[];
  onClose: () => void;
  minWidth?: number;
  shadow?: string;
}) {
  const { colors } = useUiTheme();
  const window = useSafeAreaFrame();
  const boxRef = useRef<OriginBox | null>(null);
  if (open || !boxRef.current) boxRef.current = boxOfView(anchor.current, 0) ?? boxRef.current;
  const box = boxRef.current;
  const width = box ? box.right - box.left : 0;
  const height = box ? box.bottom - box.top : 0;
  const grow = usePopGrow(open && !!box, { x: -width / 2, y: -(height / 2 + MENU_GAP) });
  if (!box) return null;
  return (
    <View style={[StyleSheet.absoluteFill, !open && HIDDEN]}>
      <Pressable accessibilityElementsHidden importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View
        accessibilityRole="menu"
        accessibilityLabel={label}
        accessibilityViewIsModal
        style={[
          { position: "absolute", top: box.bottom + MENU_GAP, right: window.width - box.right, transformOrigin: "100% 0%" },
          menuFrame(colors, window.width, minWidth, shadow),
          grow,
        ]}
      >
        <MenuRows items={items} onPicked={picked(anchor, onClose)} />
      </Animated.View>
    </View>
  );
}

const HIDDEN = { display: "none" } as const;

// The "more" button of a panel header: the rare actions of what the panel
// shows (report, block, edit) in one menu. A lone action is its own icon
// button, a menu of one row is a needless extra tap.
export function MoreMenuButton({ label, items }: { label: string; items: readonly MenuItem[] }) {
  const menu = useMenu();
  if (!items.length) return null;
  const only = items.length === 1 ? items[0] : null;
  if (only?.icon) {
    return (
      <IconButton icon={only.icon} label={only.label} tone={only.tone === "danger" ? "error" : "default"} onPress={only.onPress} />
    );
  }
  return (
    <View ref={menu.anchorRef} collapsable={false}>
      <IconButton icon="dots-horizontal" label={label} onPress={menu.toggle} menu={{ expanded: menu.open }} />
      {menu.open ? <Menu anchor={menu.anchorRef} label={label} items={items} onClose={menu.close} /> : null}
    </View>
  );
}
