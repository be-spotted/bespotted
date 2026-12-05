import { operatorPanelLink, operatorTabFromPath } from "@shared/features/moderation/operatorInboxRequest";

export { OPERATOR_PANEL_URL } from "@shared/features/moderation/operatorInboxRequest";

// An operator alert push (`/admin/reports`, `/admin/feedback`,
// `/admin/automated`) opens the matching panel queue.
export const panelLinkForPushPath = (path: string): string | null => {
  const tab = operatorTabFromPath(path);
  return tab ? operatorPanelLink(tab) : null;
};

// A push tap on an open tab arrives without a user gesture, so a blocked
// new tab falls back to opening the panel in this one.
export function openOperatorPanel(url: string) {
  const opened = window.open(url, "_blank");
  if (opened) opened.opener = null;
  else window.location.assign(url);
}
