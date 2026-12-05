import { mdiCellphone } from "@mdi/js";

import { OPEN_IN_APP_COPY } from "@shared/i18n/openInAppCopy";

import { OPEN_IN_APP_ENABLED, androidIntentUrlFor, isAndroidBrowser } from "../../lib/appLink";
import { MdiIcon } from "../../ui/MdiIcon";

export function OpenInAppLink({ spotId, language }: { spotId: string; language: string }) {
  if (!OPEN_IN_APP_ENABLED) return null;
  if (typeof navigator === "undefined" || !isAndroidBrowser(navigator.userAgent)) return null;
  return (
    <a
      className="md-button md-button-outlined detail-open-app"
      href={androidIntentUrlFor(spotId, language)}
    >
      <MdiIcon path={mdiCellphone} size={18} />
      <span className="md-label-large">
        {OPEN_IN_APP_COPY[language === "pl" ? "pl" : "en"]}
      </span>
    </a>
  );
}
