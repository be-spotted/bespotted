import React from "react";
import { KeyboardAvoidingView as ImeKeyboardAvoidingViewImpl } from "react-native-keyboard-controller";
import type { KeyboardAvoidingViewProps } from "react-native-keyboard-controller";

// Core KeyboardAvoidingView misses IME height changes on Android (Gboard
// emoji panel leaves the composer hidden), tracked upstream in
// facebook/react-native#44200. This shared wrapper follows live IME
// animations through react-native-keyboard-controller and must be used
// instead of the core component across app sheets.
export function ImeKeyboardAvoidingView(props: KeyboardAvoidingViewProps) {
  return <ImeKeyboardAvoidingViewImpl {...props} />;
}
