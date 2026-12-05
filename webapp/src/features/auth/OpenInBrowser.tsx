import { useState } from "react";
import { mdiLinkVariant, mdiOpenInNew } from "@mdi/js";

import type { AppLanguage } from "@shared/app/types";
import { OPEN_IN_BROWSER_COPY } from "@shared/i18n/openInBrowserCopy";
import { MdiIcon } from "../../ui/MdiIcon";
import { useAnalytics } from "../../lib/analytics";
import { initialEntrySource } from "../../lib/entryContext";
import { inAppBrowser } from "../../lib/entrySources";
import { browserIntentUrl, escapeHref, escapeSource, isAndroid, isIos, safariUrl } from "./browserEscape";

export function OpenInBrowser({ language }: { language: AppLanguage }) {
  const analytics = useAnalytics();
  const t = OPEN_IN_BROWSER_COPY[language];
  const [copyResult, setCopyResult] = useState<"copied" | "failed" | null>(null);
  const android = isAndroid(navigator.userAgent);
  const ios = !android && isIos(navigator.userAgent);
  const href = escapeHref(
    window.location.href,
    escapeSource(initialEntrySource(), inAppBrowser(navigator.userAgent)),
  );

  const copyLink = async () => {
    analytics.capture("auth_browser_escape", { method: "copy" });
    try {
      await navigator.clipboard.writeText(href);
      setCopyResult("copied");
    } catch {
      setCopyResult("failed");
    }
  };

  return (
    <>
      <p className="md-body-medium login-copy login-notice">{t.explain}</p>
      {android ? (
        <a
          className="login-primary-button"
          href={browserIntentUrl(href)}
          onClick={() => analytics.capture("auth_browser_escape", { method: "intent" })}
        >
          <MdiIcon path={mdiOpenInNew} size={22} />
          <span className="md-title-medium">{t.open}</span>
        </a>
      ) : null}
      {ios ? (
        <a
          className="login-primary-button"
          href={safariUrl(href)}
          onClick={() => analytics.capture("auth_browser_escape", { method: "safari" })}
        >
          <MdiIcon path={mdiOpenInNew} size={22} />
          <span className="md-title-medium">{t.openSafari}</span>
        </a>
      ) : null}
      {/* Also next to a link: a plain web view cannot open intent:// links, and iOS before 17 ignores x-safari. */}
      <button
        type="button"
        className={android || ios ? "login-secondary-button" : "login-primary-button"}
        onClick={copyLink}
      >
        <MdiIcon path={mdiLinkVariant} size={22} />
        <span className="md-title-medium">{t.copy}</span>
      </button>
      <p className="md-body-small login-copy login-escape-status" aria-live="polite">
        {copyResult === "copied" ? t.copied : copyResult === "failed" ? t.copyFailed : ""}
      </p>
    </>
  );
}
