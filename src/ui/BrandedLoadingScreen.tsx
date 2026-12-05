import React from "react";
import { ActivityIndicator, Image, StyleSheet, View, useColorScheme } from "react-native";
import { brandColors } from "./theme/brandColors";

const SPLASH_IMAGE_SIZE = 180;

const SPLASH = {
  dark: {
    background: brandColors.deepNavy,
    image: require("../../assets/splash-icon-dark.png"),
    spinner: brandColors.lightLavender,
  },
  light: {
    background: brandColors.lavenderMist,
    image: require("../../assets/splash-icon.png"),
    spinner: brandColors.purple,
  },
} as const;

export function BrandedLoadingScreen() {
  const splash = SPLASH[useColorScheme() === "dark" ? "dark" : "light"];
  return (
    <View style={[localStyles.screen, { backgroundColor: splash.background }]}>
      <Image
        accessibilityIgnoresInvertColors
        accessibilityLabel="Bespotted"
        accessible
        fadeDuration={0}
        resizeMode="contain"
        source={splash.image}
        style={localStyles.image}
      />
      <ActivityIndicator color={splash.spinner} size="small" style={localStyles.spinner} />
    </View>
  );
}

const localStyles = StyleSheet.create({
  image: {
    height: SPLASH_IMAGE_SIZE,
    width: SPLASH_IMAGE_SIZE,
  },
  screen: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
  },
  spinner: {
    marginTop: SPLASH_IMAGE_SIZE / 2 + 16,
    position: "absolute",
    top: "50%",
  },
});
