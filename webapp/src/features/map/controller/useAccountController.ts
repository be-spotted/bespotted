import { useAccountActions } from "@shared/features/map/account/useAccountActions";
import { MAP_COPY } from "@shared/features/map/mapCopy";

import { Alert } from "../../../ui/AlertHost";
import type { ProfileCtx } from "./useProfileController";

const downloadJson = (text: string, fileName: string) => {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function useAccountController(c: ProfileCtx) {
  const { t, language } = c;

  const accountActions = useAccountActions({
    ...c,
    alert: (title, message, buttons) => Alert.alert(title, message, buttons),
    alertAcrossSignOut: (title, message) => Alert.alertAcrossReload(title, message),
    // The title names the choice ("Report post"); the rows say the rest.
    openChoice: ({ title, options }) =>
      Alert.alert(title, undefined, [
        ...options.map((option) => ({ text: option.label, onPress: option.onPress })),
        { text: t.cancel, style: "cancel" as const },
      ]),
    // A file, not the clipboard: on a shared computer other apps read the clipboard.
    deliverExport: async (json) => {
      downloadJson(json, "bespotted-export.json");
      return MAP_COPY[language].exportDownloaded;
    },
  });

  return {
    ...accountActions,
  };
}

export type AccountCtx = ProfileCtx & ReturnType<typeof useAccountController>;
