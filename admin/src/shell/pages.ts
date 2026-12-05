import type { ModerationInboxTab } from "@shared/features/moderation/types";

export type PanelPage = "inbox" | "stats" | "actions" | "places" | "lab" | "hub";

export const PANEL_PAGES: readonly PanelPage[] = ["inbox", "stats", "actions", "places", "lab", "hub"];

const INBOX_TABS: readonly ModerationInboxTab[] = ["reports", "automated", "hidden", "restricted", "feedback"];

const hashParts = (hash: string) => hash.replace(/^#\/?/, "").split("/");

// The current page lives in the URL hash, so a reload or a shared link opens
// the same page without anything written to browser storage.
export const pageFromHash = (hash: string): PanelPage => {
  const [name] = hashParts(hash);
  return (PANEL_PAGES as readonly string[]).includes(name) ? (name as PanelPage) : "inbox";
};

export const hashForPage = (page: PanelPage) => (page === "inbox" ? "" : `#${page}`);

// `#inbox/feedback` opens that queue; operator alerts link here.
export const inboxTabFromHash = (hash: string): ModerationInboxTab | null => {
  const [name, tab] = hashParts(hash);
  return name === "inbox" && (INBOX_TABS as readonly string[]).includes(tab) ? (tab as ModerationInboxTab) : null;
};

export const hashForInboxTab = (tab: ModerationInboxTab) => `#inbox/${tab}`;
