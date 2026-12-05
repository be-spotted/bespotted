import React from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";

import { nativeTargetMin, radius, space, type } from "../../ui";
import { googleColors } from "../../ui/tokens/fixedColors";

const GOOGLE_G_LOGO = require("../../../assets/brand/google-g-logo.png");

// webapp/src/styles/auth.css .google-sign-in-button. Google's own colours and
// geometry, which a third-party sign-in control may keep.
const GOOGLE = {
  ...googleColors,
  disabledOpacity: 0.68,
} as const;

export function GoogleSignInButton({
  label,
  busy,
  onPress,
}: {
  label: string;
  busy: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: busy, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        pressed && !busy ? styles.pressed : null,
        busy ? styles.disabled : null,
      ]}
    >
      <View style={styles.iconBox}>
        {busy ? (
          <ActivityIndicator size="small" color={GOOGLE.spinner} />
        ) : (
          <Image source={GOOGLE_G_LOGO} style={styles.icon} resizeMode="contain" />
        )}
      </View>
      <Text style={[type.button, styles.text]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: nativeTargetMin,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: GOOGLE.border,
    backgroundColor: GOOGLE.fill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[4],
  },
  pressed: { backgroundColor: GOOGLE.pressed },
  disabled: { opacity: GOOGLE.disabledOpacity },
  iconBox: {
    position: "absolute",
    left: 14,
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  icon: { width: 18, height: 18 },
  text: { color: GOOGLE.text, letterSpacing: 0.1 },
});
