import { useEffect, useState, type ComponentProps } from "react";

import type { DirectActionsPage as DirectActionsView } from "../direct/DirectActionsPage";
import type { HubPage as HubView } from "../hub/HubPage";
import type { InboxPage as InboxView } from "../inbox/InboxPage";
import type { ModerationLabPage as LabView } from "../moderationLab/ModerationLabPage";
import type { PlacesPage as PlacesView } from "../places/PlacesPage";
import type { StatsPage as StatsView } from "../stats/StatsPage";
import type { PanelPage } from "./pages";
import { PageSkeleton } from "./PageSkeleton";

// Each page is its own file, loaded on first use or when its link is hovered.
// A loaded page renders at once: React.lazy would suspend once more and
// React holds a Suspense reveal for up to 300 ms.
type PageModule<T> = { load: () => Promise<T>; loaded: T | null };

function pageModule<T>(importer: () => Promise<T>): PageModule<T> {
  let started: Promise<T> | null = null;
  const module: PageModule<T> = {
    loaded: null,
    load: () => {
      // A failed download is forgotten, so the next attempt asks again.
      started ??= importer().then(
        (value) => (module.loaded = value),
        (error: unknown) => {
          started = null;
          throw error;
        },
      );
      return started;
    },
  };
  return module;
}

const inbox = pageModule(() => import("../inbox/InboxPage"));
const stats = pageModule(() => import("../stats/StatsPage"));
const actions = pageModule(() => import("../direct/DirectActionsPage"));
// Only this page carries MapLibre and its worker.
const places = pageModule(() => import("../places/PlacesPage"));
const lab = pageModule(() => import("../moderationLab/ModerationLabPage"));
const hub = pageModule(() => import("../hub/HubPage"));

const MODULES: Record<PanelPage, PageModule<unknown>> = { inbox, stats, actions, places, lab, hub };

export const preloadPage = (page: PanelPage): Promise<unknown> => MODULES[page].load().catch(() => undefined);

function useModule<T>(module: PageModule<T>): T | null {
  const [, setLoaded] = useState(module.loaded !== null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (module.loaded) return;
    let live = true;
    module.load().then(
      () => live && setLoaded(true),
      (failure: unknown) => live && setError(failure ?? new Error("page load failed")),
    );
    return () => {
      live = false;
    };
  }, [module]);
  if (error) throw error;
  return module.loaded;
}

export function InboxPage(props: ComponentProps<typeof InboxView>) {
  const module = useModule(inbox);
  return module ? <module.InboxPage {...props} /> : <PageSkeleton />;
}

export function StatsPage(props: ComponentProps<typeof StatsView>) {
  const module = useModule(stats);
  return module ? <module.StatsPage {...props} /> : <PageSkeleton />;
}

export function DirectActionsPage(props: ComponentProps<typeof DirectActionsView>) {
  const module = useModule(actions);
  return module ? <module.DirectActionsPage {...props} /> : <PageSkeleton />;
}

export function PlacesPage(props: ComponentProps<typeof PlacesView>) {
  const module = useModule(places);
  return module ? <module.PlacesPage {...props} /> : <PageSkeleton />;
}

export function ModerationLabPage(props: ComponentProps<typeof LabView>) {
  const module = useModule(lab);
  return module ? <module.ModerationLabPage {...props} /> : <PageSkeleton />;
}

export function HubPage(props: ComponentProps<typeof HubView>) {
  const module = useModule(hub);
  return module ? <module.HubPage {...props} /> : <PageSkeleton />;
}
