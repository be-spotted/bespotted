import type { ModerationInboxTab } from "./types";

export const OPERATOR_PUSH_PATHS: Readonly<Record<string, ModerationInboxTab>> = {
  "/admin/reports": "reports",
  "/admin/feedback": "feedback",
  "/admin/automated": "automated",
};

export const operatorTabFromPath = (path: unknown): ModerationInboxTab | null =>
  typeof path === "string" && Object.prototype.hasOwnProperty.call(OPERATOR_PUSH_PATHS, path)
    ? OPERATOR_PUSH_PATHS[path]
    : null;

export const operatorTabFromPushData = (data: unknown): ModerationInboxTab | null =>
  typeof data === "object" && data !== null
    ? operatorTabFromPath((data as { path?: unknown }).path)
    : null;

// The operator panel. It answers only inside the operator's private network;
// elsewhere the link fails to load and the queue waits there.
export const OPERATOR_PANEL_URL = "https://admin.be-spotted.org/";

// An operator alert (a push or a row in the list) opens its panel queue.
export const operatorPanelLink = (tab: ModerationInboxTab) => `${OPERATOR_PANEL_URL}#inbox/${tab}`;
