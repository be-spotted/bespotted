import { FRIENDS_PRIVACY_COPY } from "@shared/features/profile/friendsPrivacyCopy";
import { usePublicFriendsList } from "@shared/features/profile/usePublicFriendsList";

import { Button, Switch } from "../../ui/controls";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { SettingsGroup, SettingsRow } from "./SettingsRows";

// Whether others may see your Friends and Following lists.
export function FriendsListPrivacySetting({ ctx }: { ctx: MapCtx }) {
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
        <p className="settings-row-description settings-row-detail">{copy.settingHelp}</p>
        {failed ? (
          <p className="inline-error" role="alert">
            {copy.saveFailed}
          </p>
        ) : null}
        {loadFailed ? (
          <>
            <p className="inline-error" role="alert">
              {copy.loadFailed}
            </p>
            <Button compact onClick={reload}>
              {copy.retry}
            </Button>
          </>
        ) : null}
      </SettingsRow>
    </SettingsGroup>
  );
}
