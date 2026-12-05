import React from "react";
import { Modal } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

// An RN Modal is its own Android window, drawn under the status and navigation
// bars here. Release builds turn edge-to-edge off, so the app's root insets are
// zero while this window still reaches under the bars: the nested provider
// measures this window, and everything inside reads its insets.
export function FullWindowModal({
  visible = true,
  animationType = "none",
  onRequestClose,
  children,
}: React.PropsWithChildren<{
  visible?: boolean;
  animationType?: "none" | "fade";
  onRequestClose: () => void;
}>) {
  return (
    <Modal
      transparent
      visible={visible}
      animationType={animationType}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onRequestClose}
    >
      <SafeAreaProvider style={{ flex: 1 }}>{children}</SafeAreaProvider>
    </Modal>
  );
}

// A popup placed from an anchor's measureInWindow box. Its window must start
// where the app's does: with edge-to-edge off a translucent modal starts at
// the screen top and the popup would sit a status bar too high. With
// edge-to-edge on Android draws every modal translucent and both match again.
export function AnchoredModal({ onRequestClose, children }: React.PropsWithChildren<{ onRequestClose: () => void }>) {
  return (
    <Modal transparent visible animationType="none" onRequestClose={onRequestClose}>
      {children}
    </Modal>
  );
}
