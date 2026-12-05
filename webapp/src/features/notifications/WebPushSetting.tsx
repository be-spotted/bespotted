import type { AppLanguage } from "@shared/app/types";
import { pushCopy } from "@shared/features/notifications/pushCopy";
import { pushActions, usePushSnapshot } from "@shared/features/notifications/pushStore";
import { webPushCopy } from "@shared/i18n/webPushCopy";

import { Switch } from "../../ui/controls";
import { SettingsGroup, SettingsRow } from "../settings/SettingsRows";
import { webPushSupport } from "./webPush";

export function WebPushSetting({ language, title }: { language: AppLanguage; title?: string }) {
  const push = usePushSnapshot();
  const copy = pushCopy(language);
  const webCopy = webPushCopy(language);
  if (!push.userId) return null;
  const support = webPushSupport();

  if (support === "install-first") {
    return (
      <SettingsGroup title={title}>
        <SettingsRow title={copy.settingTitle}>
          <p className="settings-row-description settings-row-detail">{webCopy.installFirst}</p>
        </SettingsRow>
      </SettingsGroup>
    );
  }
  if (!push.supported) return null;

  const notice =
    push.permission === "denied"
      ? webCopy.blocked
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
        <p className="settings-row-description settings-row-detail">{copy.settingDescription}</p>
        {notice ? (
          <p className="settings-row-description settings-row-detail" role="status">
            {notice}
          </p>
        ) : null}
      </SettingsRow>
    </SettingsGroup>
  );
}
