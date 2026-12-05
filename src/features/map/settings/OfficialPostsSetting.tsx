import React from "react";

import type { AppLanguage } from "../../../app/types";
import { Switch } from "../../../ui/controls/Switch";
import { OFFICIAL_POSTS_COPY } from "./officialPostsCopy";
import { SettingsGroup, SettingsRow } from "./SettingsRows";

export type OfficialPostsSettingContext = {
  hideOfficialPosts: boolean;
  language: AppLanguage;
  updateHideOfficialPosts: (hide: boolean) => void | Promise<void>;
};

// webapp/src/features/settings/SettingsRows.tsx SettingsFeedContent: a
// first-screen row, so no helper line.
export function OfficialPostsSetting({ ctx }: { ctx: OfficialPostsSettingContext }) {
  const copy = OFFICIAL_POSTS_COPY[ctx.language];
  return (
    <SettingsGroup title={copy.sectionTitle}>
      <SettingsRow
        title={copy.title}
        control={
          <Switch
            checked={ctx.hideOfficialPosts}
            label={copy.title}
            onChange={(hide) => void ctx.updateHideOfficialPosts(hide)}
          />
        }
      />
    </SettingsGroup>
  );
}
