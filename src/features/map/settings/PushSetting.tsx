import React from "react";

import type { AppLanguage } from "../../../app/types";
import { Button } from "../../../ui/controls/Button";
import { Switch } from "../../../ui/controls/Switch";
import { openSystemNotificationSettings } from "../../notifications/nativePush";
import { pushCopy } from "../../notifications/pushCopy";
import { pushActions, usePushSnapshot } from "../../notifications/pushStore";
import { SettingsGroup, SettingsNote, SettingsRow } from "./SettingsRows";

// webapp/src/features/notifications/WebPushSetting.tsx: push for posts from
// people you follow. When the phone blocks notifications, the row says so and
// opens the system settings, where only the person can turn them back on.
export function PushSetting({ language, title }: { language: AppLanguage; title: string }) {
  const push = usePushSnapshot();
  const copy = pushCopy(language);
  if (!push.supported || !push.userId) return null;
  const notice =
    push.permission === "denied"
      ? copy.blocked
      : push.error === "unavailable"
        ? copy.unavailable
        : push.error === "failed"
          ? copy.failed
          : "";
  return (
    <SettingsGroup title={title}>
      <SettingsRow
        title={copy.settingTitle}
        control={
          <Switch
            checked={push.enabled}
            label={copy.settingTitle}
            disabled={push.busy}
            onChange={(next) => void (next ? pushActions().enable() : pushActions().disable())}
          />
        }
      >
        <SettingsNote>{copy.settingDescription}</SettingsNote>
        {notice ? <SettingsNote>{notice}</SettingsNote> : null}
        {push.permission === "denied" ? (
          <Button mode="text" size="compact" label={copy.openSystemSettings} onPress={openSystemNotificationSettings} style={{ alignSelf: "flex-start" }} />
        ) : null}
      </SettingsRow>
    </SettingsGroup>
  );
}
