import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import type { TrackEvent } from "../session/useMapSession";
import { createFixSession, type FixSession } from "./fixSession";
import { readMapCenter, type MapCenter } from "../mapCenter";
import type { LocationCopy } from "./locationCopy";
import {
  currentFix,
  lastKnownFix,
  readAccess,
  watchFixes,
  type Fix,
} from "./locationProvider";
import {
  classifyFailure,
  distanceMeters,
  FIRST_FIX_WAIT_MS,
  LAST_KNOWN_FALLBACK_ACCURACY_METERS,
  LAST_KNOWN_FALLBACK_MAX_AGE_MS,
  LAST_KNOWN_MAX_ACCURACY_METERS,
  LAST_KNOWN_MAX_AGE_MS,
  LOCATE_TIMEOUT_MS,
  LOCATION_FAILURE_COPY_KEY,
  LOCATION_FAILURE_REASON,
  REDUNDANT_FIX_METERS,
  SILENT_FIX_TIMEOUT_MS,
  type Coordinate,
  type LocationFailure,
  type LocationStatus,
  type ViewSnapshot,
} from "./locationLogic";
import {
  commitFix,
  dropIfStale,
  EMPTY_POSITION,
  feedPositionOf,
  searchBiasOf,
  syncAnchor,
  userPositionOf,
  type PositionState,
} from "./locationPosition";

export type CurrentLocationInput = {
  center: MapCenter;
  draftCoordinate: Coordinate;
  placing: boolean;
  sheetOpen: boolean;
  copy: LocationCopy;
  track: TrackEvent;
  setSnack: (message: string) => void;
  isFeedScrolled: () => boolean;
  onExplicitFix: (coordinate: Coordinate, options: { moveDraft: boolean }) => void;
};

export type CurrentLocation = {
  userPosition: Coordinate | null;
  feedPosition: Coordinate | null;
  searchBias: Coordinate | null;
  status: LocationStatus;
  ready: boolean;
  locate: () => Promise<void>;
  noteInteraction: () => void;
  syncFeedAnchor: () => boolean;
};

type CommitMode = { exact: boolean; force: boolean };

// userPosition feeds the dot and the distance labels and follows every fix of
// 75 m or more. feedPosition anchors the feed query and moves only after 500 m
// and 5 min, never while the feed is scrolled, or on an explicit tap or
// refresh. Positions that leave the device are rounded unless the person
// tapped locate (see locationPosition). A foreground-only watch (Balanced, 75 m)
// keeps the position fresh while the app is active and access is already
// granted. It never prompts. Only locate() prompts, and only a locate() tap may
// move the camera or, with a fresh fix, the draft pin.
export function useCurrentLocation(input: CurrentLocationInput): CurrentLocation {
  const [positionState, setPositionState] = useState<PositionState>(EMPTY_POSITION);
  const [status, setStatus] = useState<LocationStatus>("idle");
  const [watching, setWatching] = useState(false);
  const [ready, setReady] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");

  const inputRef = useRef(input);
  inputRef.current = input;
  const stateRef = useRef<PositionState>(EMPTY_POSITION);
  const epochRef = useRef(0);
  const sessionRef = useRef<FixSession | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    epochRef.current += 1;
  }, [input.placing, input.sheetOpen]);

  const update = useCallback((change: (state: PositionState) => PositionState) => {
    if (!mountedRef.current) return;
    const previous = stateRef.current;
    const next = change(previous);
    stateRef.current = next;
    if (
      previous.held?.position !== next.held?.position ||
      previous.held?.exact !== next.held?.exact ||
      previous.anchor !== next.anchor
    ) {
      setPositionState(next);
    }
  }, []);

  const commit = useCallback(
    (fix: Fix, mode: CommitMode) =>
      update((state) =>
        commitFix(state, fix, {
          ...mode,
          now: Date.now(),
          feedScrolled: inputRef.current.isFeedScrolled(),
        }),
      ),
    [update],
  );
  const commitSilent = useCallback(
    (fix: Fix) => commit(fix, { exact: false, force: false }),
    [commit],
  );
  const clearPosition = useCallback(() => update(() => EMPTY_POSITION), [update]);

  const noteInteraction = useCallback(() => {
    epochRef.current += 1;
  }, []);

  const snapshot = useCallback((): ViewSnapshot => {
    const { center, draftCoordinate, placing } = inputRef.current;
    return {
      centers: [readMapCenter(center)],
      draft: draftCoordinate,
      placing,
      interactionEpoch: epochRef.current,
    };
  }, []);

  const syncFeedAnchor = useCallback(() => {
    const before = stateRef.current.anchor;
    update((state) => syncAnchor(state, Date.now()));
    return stateRef.current.anchor !== before;
  }, [update]);

  const refreshSilently = useCallback(async () => {
    try {
      const access = await readAccess(false);
      if (!mountedRef.current) return;
      const granted = access.servicesEnabled && access.permission === "granted";
      setWatching(granted);
      if (!granted) return clearPosition();
      const known = await lastKnownFix(LAST_KNOWN_MAX_AGE_MS, LAST_KNOWN_MAX_ACCURACY_METERS);
      commitSilent(known ?? (await currentFix(SILENT_FIX_TIMEOUT_MS, false)));
    } catch {
    } finally {
      update((state) => dropIfStale(state, Date.now()));
      if (mountedRef.current) setReady(true);
    }
  }, [clearPosition, commitSilent, update]);

  const moveView = useCallback((fix: Fix, fresh: boolean) => {
    const effect = sessionRef.current?.apply(snapshot(), fix.coordinate, fresh);
    if (!effect?.moveCamera) return false;
    inputRef.current.onExplicitFix(fix.coordinate, { moveDraft: effect.moveDraft });
    return true;
  }, [snapshot]);

  const runLocate = useCallback(async () => {
    const { copy, track, setSnack } = inputRef.current;
    track("location_requested", { fresh: true });
    setStatus("locating");
    const session = createFixSession(snapshot());
    sessionRef.current = session;

    const fail = (failure: LocationFailure, quiet = false) => {
      if (!mountedRef.current) return;
      setStatus(failure);
      track("location_failed", { reason: LOCATION_FAILURE_REASON[failure] });
      if (!quiet) setSnack(copy[LOCATION_FAILURE_COPY_KEY[failure]]);
    };
    const noAccess = (failure: LocationFailure) => {
      setWatching(false);
      clearPosition();
      fail(failure);
    };

    try {
      const access = await readAccess(true);
      if (!access.servicesEnabled) return noAccess("servicesOff");
      if (access.permission !== "granted") {
        return noAccess(access.permission === "blocked" ? "blocked" : "denied");
      }
      setWatching(true);

      const held = stateRef.current.held;
      const interim: Fix | null =
        held && Date.now() - held.fixedAt < LAST_KNOWN_MAX_AGE_MS
          ? { coordinate: held.position, timestamp: held.fixedAt }
          : await lastKnownFix(LAST_KNOWN_MAX_AGE_MS, LAST_KNOWN_MAX_ACCURACY_METERS);
      let interimMoved = false;
      if (interim) {
        commit(interim, { exact: true, force: false });
        interimMoved = moveView(interim, false);
      }

      try {
        const fresh = await currentFix(LOCATE_TIMEOUT_MS, true);
        commit(fresh, { exact: true, force: true });
        const redundant =
          interimMoved &&
          !snapshot().placing &&
          !!interim &&
          distanceMeters(interim.coordinate, fresh.coordinate) < REDUNDANT_FIX_METERS;
        if (!redundant) moveView(fresh, true);
        if (!mountedRef.current) return;
        setStatus("ok");
        track("location_resolved", { source: "current" });
      } catch (error) {
        const reason = classifyFailure(error);
        const fallback =
          interim ?? (await lastKnownFix(
            LAST_KNOWN_FALLBACK_MAX_AGE_MS,
            LAST_KNOWN_FALLBACK_ACCURACY_METERS,
          ));
        const stale = session.isStale(snapshot());
        if (fallback) commit(fallback, { exact: true, force: false });
        if (!fallback || snapshot().placing) return fail(reason, stale);
        const moved = interim ? interimMoved && !stale : moveView(fallback, false);
        if (!moved) return fail(reason, true);
        if (!mountedRef.current) return;
        setStatus("ok");
        track("location_resolved", { source: "last_known", failure: reason });
        setSnack(copy.locationApproximate);
      }
    } catch {
      fail("unavailable");
    }
  }, [clearPosition, commit, moveView, snapshot]);

  const locate = useCallback(() => {
    if (inFlightRef.current) {
      sessionRef.current?.rearm(snapshot());
      const held = stateRef.current.held;
      if (held && Date.now() - held.fixedAt < LAST_KNOWN_MAX_AGE_MS) {
        moveView({ coordinate: held.position, timestamp: held.fixedAt }, false);
      }
      return inFlightRef.current;
    }
    const run = runLocate().finally(() => {
      inFlightRef.current = null;
    });
    inFlightRef.current = run;
    return run;
  }, [moveView, runLocate, snapshot]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setReady(true), FIRST_FIX_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (appActive) void refreshSilently();
  }, [appActive, refreshSilently]);

  useEffect(() => {
    if (!watching || !appActive) return;
    let cancelled = false;
    let subscription: { remove: () => void } | null = null;
    watchFixes(commitSilent)
      .then((next) => {
        if (cancelled) next.remove();
        else subscription = next;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [appActive, commitSilent, watching]);

  const searchBias = useMemo(() => searchBiasOf(positionState), [positionState]);

  return {
    userPosition: userPositionOf(positionState),
    feedPosition: feedPositionOf(positionState),
    searchBias,
    status,
    ready,
    locate,
    noteInteraction,
    syncFeedAnchor,
  };
}
