import { useEffect, useRef } from "react";

import { signOutAndForget } from "@shared/features/map/account/accountCaches";
import { DONATE_COPY, DONATE_URL } from "@shared/i18n/donateCopy";
import { SETTINGS_COPY } from "@shared/i18n/settingsCopy";
import { SHELL_COPY } from "@shared/i18n/shellCopy";

import { Sheet, SheetHeader } from "../../ui/Sheet";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";
import { WebPushSetting } from "../notifications/WebPushSetting";
import { SettingsPrivacyPage } from "./SettingsPrivacyPage";
import { SettingsPreferences } from "./SettingsPreferences";
import { SettingsFeedContent, SettingsGroup, SettingsLinkRow } from "./SettingsRows";

function SettingsMainPage({ ctx }: { ctx: MapCtx }) {
  const { t } = ctx;
  const donate = DONATE_COPY[ctx.language];
  return (
    <>
      <SettingsPreferences ctx={ctx} />
      <WebPushSetting language={ctx.language} title={t.notifications} />
      <SettingsFeedContent ctx={ctx} />
      <SettingsGroup>
        <SettingsLinkRow
          title={t.privacyAndData}
          onClick={() => ctx.setSettingsPage("privacy")}
        />
      </SettingsGroup>
      <SettingsGroup title={SETTINGS_COPY[ctx.language].about}>
        {!ctx.demo && ctx.feedbackAvailable ? (
          <SettingsLinkRow title={SHELL_COPY[ctx.language].feedbackShort} onClick={() => ctx.openFeedback()} />
        ) : null}
        <SettingsLinkRow
          title={donate.title}
          onClick={() => window.open(DONATE_URL, "_blank", "noopener,noreferrer")}
        />
      </SettingsGroup>
      {/* A phone signs out from the account menu; wide screens have no menu. */}
      {!ctx.readOnlyGuest && ctx.wide ? (
        <SettingsGroup>
          <SettingsLinkRow
            title={t.logout}
            chevron={false}
            disabled={!ctx.clerk}
            onClick={() => void signOutAndForget(ctx.clerk, ctx.currentUserId)}
          />
        </SettingsGroup>
      ) : null}
    </>
  );
}

export function SettingsSheet({ ctx }: { ctx: MapCtx }) {
  const { settingsOpen, settingsPage, setSettingsPage } = ctx;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownPage = useRef(settingsPage);
  useEffect(() => {
    if (!settingsOpen && settingsPage !== "main") setSettingsPage("main");
  }, [settingsOpen, settingsPage, setSettingsPage]);
  useEffect(() => {
    if (shownPage.current === settingsPage) return;
    shownPage.current = settingsPage;
    titleRef.current?.focus();
  }, [settingsPage]);
  if (!settingsOpen) return null;
  const privacy = settingsPage === "privacy";
  const title = privacy ? ctx.t.privacyAndData : ctx.t.settings;
  return (
    <Sheet label={title}>
      <SheetHeader
        nav={{
          kind: "back",
          language: ctx.language,
          onClick: () =>
            ctx.navigateBack(() => (settingsPage !== "main" ? setSettingsPage("main") : ctx.setSettingsOpen(false))),
        }}
        title={title}
        titleRef={titleRef}
      />
      <div key={settingsPage} className="sheet-scroll settings-body">
        {privacy ? <SettingsPrivacyPage ctx={ctx} /> : <SettingsMainPage ctx={ctx} />}
      </div>
    </Sheet>
  );
}
