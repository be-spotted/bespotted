import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { mdiAccountCircleOutline, mdiArrowLeft, mdiClose, mdiMagnify } from "@mdi/js";

import { SHELL_COPY } from "@shared/i18n/shellCopy";
import { SIGN_IN_PROMPT_COPY } from "@shared/i18n/signInPromptCopy";

import { MdiIcon } from "../../ui/MdiIcon";
import { ProfileAvatar } from "../../ui/Avatar";
import { IconButton, Spinner } from "../../ui/controls";
import { mediaUrlFor } from "../../lib/media";
import { SEARCH_INPUT_ID } from "../shell/NavRail";
import { CountBadge } from "../../ui/CountBadge";
import { AccountMenu } from "../shell/AccountMenu";
import type { MapCtx } from "./controller/useTrustPanelsWeb";
import { SearchSuggestionList } from "./SearchSuggestionList";
import { RecentSearchList } from "./RecentSearchList";
import { useRecentSearches } from "./useRecentSearches";
import { useSearchText } from "@shared/features/map/search/useSearchText";
import { useSteadySuggestions } from "@shared/features/map/search/useSteadySuggestions";

// Search and the suggestion panel: a pill with a dropdown over the map on
// desktop, where the navigation rail holds the account actions. On a phone,
// a search button beside the account button that grows into the same pill.
export function SearchSection({ ctx }: { ctx: MapCtx }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [highlight, setHighlight] = useState(-1);
  const { t, searching } = ctx;
  const { text, change, synced } = useSearchText(ctx.searchQuery, ctx.setSearchQuery);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuAnchorRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback((refocus: boolean) => {
    setMenuOpen(false);
    if (refocus) menuAnchorRef.current?.focus();
  }, []);
  const trimmed = text.trim();
  const view = useSteadySuggestions({
    query: trimmed,
    items: ctx.searchSuggestions,
    pending: ctx.searchSuggestionsPending || !synced,
    emptyEligible: ctx.showSearchEmpty,
  });
  const suggestions = view.items;
  const answered = !view.stale && !view.showLoading;
  const recents = useRecentSearches();

  useEffect(() => setHighlight(-1), [suggestions]);

  // Enter before the answer for the typed text: run it once the answer is in.
  const submitLater = useRef(false);

  // The pill opens from local state at once; the screen behind it follows.
  const [opening, setOpening] = useState(false);
  const phoneOpen = !ctx.wide && (ctx.searchFullscreenOpen || opening);
  useEffect(() => {
    if (ctx.searchFullscreenOpen || ctx.wide) setOpening(false);
  }, [ctx.searchFullscreenOpen, ctx.wide]);

  // The phone pill stays mounted while it shrinks back into the button. The
  // ref keeps it mounted on the first render after closing too: a remount
  // would autofocus the input and open search again. The timer covers a page
  // that never sends animationend.
  const wasPhoneOpen = useRef(phoneOpen);
  const [shrinking, setShrinking] = useState(false);
  const closing = !phoneOpen && !ctx.wide && (shrinking || wasPhoneOpen.current);
  useLayoutEffect(() => {
    const justClosed = wasPhoneOpen.current && !phoneOpen && !ctx.wide;
    wasPhoneOpen.current = phoneOpen;
    setShrinking(justClosed);
    if (!justClosed) return;
    const timer = window.setTimeout(() => setShrinking(false), 400);
    return () => window.clearTimeout(timer);
  }, [phoneOpen, ctx.wide]);

  // The screen renders the open search in a transition, so the pill and the
  // typed keys never wait for it.
  const closeSearch = () => {
    setOpening(false);
    ctx.clearSearch();
  };

  const expand = () => {
    if (ctx.searchFocused && ctx.searchExpanded) return;
    startTransition(() => {
      ctx.setSearchFocused(true);
      ctx.setSearchExpanded(true);
    });
  };

  // X empties the field and keeps search open; the back arrow and Back close it.
  const clearText = () => {
    change("");
    setHighlight(-1);
    submitLater.current = false;
    inputRef.current?.focus();
    expand();
  };

  // A search counts as run once a result is picked or the place search runs.
  const pick = (item: (typeof suggestions)[number]) => {
    recents.remember(trimmed);
    ctx.selectSearchSuggestion(item);
  };

  const fillRecent = (query: string) => {
    change(query);
    setHighlight(-1);
    inputRef.current?.focus();
    expand();
  };

  const submitSearch = () => {
    if (trimmed && !answered) {
      submitLater.current = true;
    } else if (trimmed) {
      if (suggestions.length > 0) pick(suggestions[0]);
      else {
        recents.remember(trimmed);
        void ctx.searchPlace();
      }
    } else {
      inputRef.current?.focus();
      expand();
    }
  };

  const showRecents =
    !trimmed && recents.recent.length > 0 && !closing && (ctx.wide ? ctx.searchExpanded : phoneOpen);
  const optionCount = showRecents ? recents.recent.length : suggestions.length;

  const runSearch = () => {
    const recent = showRecents && highlight >= 0 ? recents.recent[highlight] : null;
    const chosen = !showRecents && highlight >= 0 ? suggestions[highlight] : null;
    if (recent) fillRecent(recent);
    else if (chosen) pick(chosen);
    else submitSearch();
  };

  useEffect(() => {
    if (!submitLater.current || !answered) return;
    submitLater.current = false;
    submitSearch();
  });

  const hidden = ctx.wide ? ctx.placing || ctx.composer : ctx.fullScreenOpen;

  // The menu hangs on the avatar button: when the button leaves the screen
  // the menu is closed, and does not come back with it.
  const avatarShown = !ctx.wide && !hidden && !phoneOpen && !closing;
  useEffect(() => {
    if (!avatarShown) setMenuOpen(false);
  }, [avatarShown]);

  if (hidden) return null;

  // The pill is one control: a press anywhere outside its buttons goes to the
  // field, and keeps the focus there instead of blurring it first. The icon
  // leaves the focus as it is, since its click depends on it.
  const onSurfaceMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    if (event.target.closest("input, button:not(.search-icon-button)")) return;
    event.preventDefault();
    if (!event.target.closest(".search-icon-button")) inputRef.current?.focus();
  };

  const onIconClick = () => {
    if (trimmed && document.activeElement === inputRef.current) runSearch();
    else inputRef.current?.focus();
  };

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && optionCount) {
      event.preventDefault();
      setHighlight((index) => Math.min(optionCount - 1, index + 1));
    } else if (event.key === "ArrowUp" && optionCount) {
      event.preventDefault();
      setHighlight((index) => Math.max(-1, index - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      runSearch();
    }
  };

  const phone = !ctx.wide;
  const alertsCount = ctx.unreadNotificationsCount + ctx.messagesBadge;
  const alertsName =
    ctx.messagesBadge > 0 ? `${t.notifications}, ${ctx.messagesCopy.title}` : t.notifications;
  const alertsLabel = `${alertsName} ${alertsCount}`;
  const accountLabel = ctx.readOnlyGuest ? SIGN_IN_PROMPT_COPY[ctx.language].account : SHELL_COPY[ctx.language].account;

  // A phone keeps the map clear: search is one button beside the account
  // button until it is opened.
  if (phone && !phoneOpen && !closing) {
    return (
      <div className="top-actions">
        <button
          type="button"
          className={`top-action-button${trimmed ? " searching" : ""}`}
          aria-label={SHELL_COPY[ctx.language].search}
          title={SHELL_COPY[ctx.language].search}
          onClick={() => {
            setOpening(true);
            expand();
          }}
        >
          <MdiIcon path={mdiMagnify} size={24} />
        </button>
        <button
          type="button"
          className={`top-action-button top-profile-button${ctx.readOnlyGuest ? " guest" : ""}`}
          aria-label={alertsCount > 0 ? `${accountLabel} (${alertsLabel})` : accountLabel}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          title={accountLabel}
          ref={menuAnchorRef}
          data-feedback-anchor="below"
          onClick={() => {
            // The note hangs on this button: a tap puts it away, and the
            // menu never opens over it.
            if (ctx.feedbackOpen) ctx.closeFeedback();
            else setMenuOpen((open) => !open);
          }}
        >
          {ctx.readOnlyGuest ? (
            <MdiIcon path={mdiAccountCircleOutline} size={26} />
          ) : (
            <ProfileAvatar avatarUri={mediaUrlFor(ctx.effectiveUserAvatarSmall)} name={ctx.userName} size={36} />
          )}
          {!ctx.readOnlyGuest ? <CountBadge count={alertsCount} className="on-corner" /> : null}
        </button>
        {menuOpen ? <AccountMenu ctx={ctx} anchor={menuAnchorRef} onClose={closeMenu} /> : null}
      </div>
    );
  }

  return (
    <div className={`search-section${phone ? " phone" : ""}${closing ? " closing" : ""}`}>
      <div
        className="search-surface"
        onMouseDown={onSurfaceMouseDown}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) setShrinking(false);
        }}
      >
        {phone ? (
          <IconButton icon={mdiArrowLeft} size={22} label={t.back} onClick={closeSearch} />
        ) : (
          <button
            type="button"
            className="search-icon-button"
            tabIndex={-1}
            aria-label={SHELL_COPY[ctx.language].search}
            title={SHELL_COPY[ctx.language].search}
            onClick={onIconClick}
          >
            <MdiIcon path={mdiMagnify} size={22} />
          </button>
        )}
        <input
          ref={inputRef}
          id={SEARCH_INPUT_ID}
          autoFocus={phone}
          className="search-input md-body-large"
          type="search"
          enterKeyHint="search"
          role="combobox"
          aria-expanded={ctx.showSearchSuggestionPanel || showRecents}
          aria-controls="search-suggestions"
          aria-activedescendant={highlight >= 0 ? `search-option-${highlight}` : undefined}
          aria-label={t.searchPlaceholder}
          placeholder={searching ? t.searchActive : t.searchPlaceholder}
          value={text}
          onChange={(event) => {
            change(event.target.value);
            expand();
          }}
          onFocus={expand}
          onBlur={() => {
            ctx.setSearchFocused(false);
            if (phone && !trimmed) {
              setOpening(false);
              ctx.setSearchExpanded(false);
            }
          }}
          onKeyDown={onInputKeyDown}
        />
        {trimmed ? (
          <IconButton icon={mdiClose} size={20} label={t.clearSearch} onClick={clearText} />
        ) : null}
        {searching ? <Spinner size={20} label={t.searchingPlaces} /> : null}
      </div>
      {showRecents ? (
        <RecentSearchList
          recent={recents.recent}
          highlight={highlight}
          language={ctx.language}
          onPick={fillRecent}
          onForget={recents.forget}
          onClear={recents.clear}
        />
      ) : ctx.showSearchSuggestionPanel ? (
        <SearchSuggestionList
          ctx={ctx}
          view={view}
          highlight={highlight}
          query={trimmed}
          onSelect={pick}
        />
      ) : null}
    </div>
  );
}
