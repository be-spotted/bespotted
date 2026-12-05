import type { MouseEvent, ReactNode } from "react";

import { COPY } from "../copy";
import { BRAND_MARK } from "./brandMark";
import { preloadPage } from "./pageModules";
import { PANEL_PAGES, hashForPage, type PanelPage } from "./pages";

const LABELS: Record<PanelPage, string> = {
  inbox: COPY.navInbox,
  stats: COPY.navStats,
  actions: COPY.navActions,
  places: COPY.navPlaces,
  lab: COPY.navLab,
  hub: COPY.navHub,
};

const pageHref = (page: PanelPage) =>
  hashForPage(page) || `${window.location.pathname}${window.location.search}`;

const navigate = (next: PanelPage) => (event: MouseEvent) => {
  if (next !== "inbox") return;
  // An empty hash would leave a bare "#" in the address bar.
  event.preventDefault();
  window.history.pushState(null, "", pageHref("inbox"));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};

type Props = { page: PanelPage; account: ReactNode };

export function TopBar({ page, account }: Props) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Brand />
        <nav className="nav" aria-label={COPY.panelTitle}>
          {PANEL_PAGES.map((name) => (
            <a
              key={name}
              href={pageHref(name)}
              aria-current={page === name ? "page" : undefined}
              onClick={navigate(name)}
              onPointerEnter={() => void preloadPage(name)}
              onFocus={() => void preloadPage(name)}
            >
              {LABELS[name]}
            </a>
          ))}
        </nav>
        <div className="topbar-end">{account}</div>
      </div>
    </header>
  );
}

// Holds the account button's place until Clerk knows who is signed in.
export function AccountPlaceholder() {
  return (
    <span className="account-button account-placeholder" aria-hidden="true">
      <span className="avatar skeleton" />
    </span>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <img src={BRAND_MARK} alt="" width={28} height={28} />
      <span className="brand-name">Bespotted</span>
      <span className="brand-sub">{COPY.panelTitle}</span>
    </div>
  );
}
