import { StatusBar } from "expo-status-bar";
import React, { useState } from "react";
import { BackHandler, ScrollView, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import type { AppLanguage } from "../../app/types";
import { UI_GALLERY_COPY } from "../../i18n/uiGalleryCopy";
import { Tabs } from "../lists/Tabs";
import { AlertHost } from "../overlays/AlertHost";
import { ToastHost, useToastQueue } from "../overlays/ToastHost";
import { UiThemeProvider, useUiTheme } from "../theme/UiTheme";
import { space, type, type UiThemeName } from "../tokens/webTokens";
import { ControlsGallery } from "./ControlsGallery";
import { ListsGallery } from "./ListsGallery";
import { GallerySheet, OverlaysGallery } from "./OverlaysGallery";

// Dev builds only (App.tsx mounts it when EXPO_PUBLIC_UI_GALLERY=1): every
// shared primitive in every state, in each theme, for review screenshots.
export default function UiGalleryApp() {
  const [theme, setTheme] = useState<UiThemeName>("oled");
  const [language, setLanguage] = useState<AppLanguage>("pl");
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <UiThemeProvider name={theme}>
          <GalleryScreen theme={theme} onTheme={setTheme} language={language} onLanguage={setLanguage} />
        </UiThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function GalleryScreen({
  theme,
  onTheme,
  language,
  onLanguage,
}: {
  theme: UiThemeName;
  onTheme: (theme: UiThemeName) => void;
  language: AppLanguage;
  onLanguage: (language: AppLanguage) => void;
}) {
  const { colors, dark } = useUiTheme();
  const insets = useSafeAreaInsets();
  const copy = UI_GALLERY_COPY[language];
  const toasts = useToastQueue();
  const [sheetOpen, setSheetOpen] = useState(false);
  React.useEffect(() => {
    if (!sheetOpen) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setSheetOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [sheetOpen]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <StatusBar style={dark ? "light" : "dark"} />
      <View style={{ paddingHorizontal: space[4], paddingTop: space[3], gap: space[2] }}>
        <Text accessibilityRole="header" style={[type.title, { color: colors.textPrimary }]}>
          {copy.title}
        </Text>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingLeft: space[2] }}>
        <Tabs
          fit
          label={copy.theme}
          current={theme}
          onSelect={onTheme}
          tabs={[
            { key: "oled", label: copy.themeOled },
            { key: "light", label: copy.themeLight },
            { key: "dark", label: copy.themeDark },
          ]}
        />
        <Tabs
          fit
          label={copy.language}
          current={language}
          onSelect={onLanguage}
          tabs={[
            { key: "pl", label: "PL" },
            { key: "en", label: "EN" },
          ]}
        />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space[7] }}>
        <ControlsGallery copy={copy} />
        <ListsGallery copy={copy} language={language} />
        <OverlaysGallery copy={copy} onOpenSheet={() => setSheetOpen(true)} showToast={toasts.show} />
      </ScrollView>
      {sheetOpen ? <GallerySheet copy={copy} language={language} onClose={() => setSheetOpen(false)} /> : null}
      <ToastHost items={toasts.items} onDone={toasts.done} />
      <AlertHost language={language} />
    </View>
  );
}
