import { StyleSheet } from "react-native";

// The note and its thanks lie on the map and over the top bar's buttons,
// which raise themselves on Android: a bare full-screen layer above them, so
// its own elevation draws no shadow.
export const FEEDBACK_LAYER = StyleSheet.create({
  layer: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 200, elevation: 200 },
}).layer;
