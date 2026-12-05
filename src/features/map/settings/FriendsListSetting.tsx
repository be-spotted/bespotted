import React from "react";

import type { AppLanguage } from "../../../app/types";
import type { BespottedApi } from "../../../lib/api/client";
import { Button } from "../../../ui/controls/Button";
import { Switch } from "../../../ui/controls/Switch";
import { FRIENDS_PRIVACY_COPY } from "../../profile/friendsPrivacyCopy";
import { usePublicFriendsList } from "../../profile/usePublicFriendsList";
import { SettingsGroup, SettingsNote, SettingsRow } from "./SettingsRows";

export type FriendsListSettingContext = {
  api: BespottedApi;
  currentUserId: string;
  demo: boolean;
  language: AppLanguage;
  readOnlyGuest: boolean;
};

// webapp/src/features/settings/FriendsListPrivacySetting.tsx: whether others
// may see your Friends and Following lists.
export function FriendsListSetting({ ctx }: { ctx: FriendsListSettingContext }) {
  const copy = FRIENDS_PRIVACY_COPY[ctx.language];
  const enabled = !ctx.readOnlyGuest && !ctx.demo;
  const { failed, loaded, loadFailed, publicFriendsList, reload, save } = usePublicFriendsList(
    ctx.api,
    ctx.currentUserId,
    enabled,
  );
  if (!enabled) return null;
  return (
    <SettingsGroup>
      <SettingsRow
        title={copy.settingTitle}
        control={
          <Switch
            checked={publicFriendsList}
            label={copy.settingTitle}
            disabled={!loaded}
            onChange={(next) => void save(next)}
          />
        }
      >
        <SettingsNote>{copy.settingHelp}</SettingsNote>
        {failed ? <SettingsNote tone="error">{copy.saveFailed}</SettingsNote> : null}
        {loadFailed ? (
          <>
            <SettingsNote tone="error">{copy.loadFailed}</SettingsNote>
            <Button size="compact" label={copy.retry} onPress={reload} style={{ alignSelf: "flex-start" }} />
          </>
        ) : null}
      </SettingsRow>
    </SettingsGroup>
  );
}
