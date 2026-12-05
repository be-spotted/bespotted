import React, { createContext, useContext } from "react";

import { AlertHost, ToastHost, useToastQueue, type ToastClassifier } from "../ui";
import { toastKind } from "../features/map/view/toastMessages";
import type { AppLanguage } from "./types";

type ShowToast = ReturnType<typeof useToastQueue>["show"];

const AppToastContext = createContext<ShowToast>(() => undefined);

const classify: ToastClassifier = toastKind;

// The one ToastHost and the one AlertHost of the app (webapp/src/ui/Toast.tsx
// and AlertHost.tsx). `Alert.alert` from src/ui and `useAppToast` reach them
// from anywhere under the app root.
export function AppOverlays({ language, children }: React.PropsWithChildren<{ language: AppLanguage }>) {
  const toast = useToastQueue(classify);
  return (
    <AppToastContext.Provider value={toast.show}>
      {children}
      <ToastHost items={toast.items} onDone={toast.done} />
      <AlertHost language={language} />
    </AppToastContext.Provider>
  );
}

export const useAppToast = () => useContext(AppToastContext);
