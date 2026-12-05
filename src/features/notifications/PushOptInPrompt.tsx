import React from "react";

import type { AppLanguage } from "../../app/types";
import { useAnalytics } from "../../lib/analytics";
import { Dialog, DialogText } from "../../ui/overlays/Dialog";
import { pushCopy } from "./pushCopy";
import { pushActions, usePushSnapshot } from "./pushStore";

// The one push question, in the shared Dialog: a plain title, one line of
// what it sends, "Włącz" and "Nie teraz". It waits for the analytics choice
// and the rules, so two dialogs never stack. Only a choice closes it.
export function PushOptInPrompt({
  blocked,
  language,
}: {
  blocked: boolean;
  language: AppLanguage;
}) {
  const analytics = useAnalytics();
  const push = usePushSnapshot();
  const copy = pushCopy(language);
  if (blocked || !push.promptVisible || !analytics.consentDecided) return null;

  return (
    <Dialog
      title={copy.promptTitle}
      primary={{
        label: copy.promptAccept,
        loading: push.busy,
        disabled: push.busy,
        onPress: () => void pushActions().enable(),
      }}
      secondary={{
        label: copy.promptDecline,
        disabled: push.busy,
        onPress: () => void pushActions().dismissPrompt(),
      }}
    >
      <DialogText>{copy.promptBody}</DialogText>
    </Dialog>
  );
}
