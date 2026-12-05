import { useEffect, useState } from "react";

import { MapLayerSlot } from "./MapLayerSlot";
import { SearchSection } from "./SearchSection";
import { FeedSection } from "./FeedSection";
import { CategoryChips } from "./CategoryChips";
import { MapStatusSection } from "./MapStatusSection";
import { SnackbarHost } from "./SnackbarHost";
import { PortalHost, ModalHost } from "./PortalHost";
import { NavRail } from "../shell/NavRail";
import { PanelResizer } from "../shell/PanelResizer";
import { usePanelSlide } from "../shell/usePanelSlide";
import { usePanelWidth } from "../shell/usePanelWidth";
import { SpotHoverContext, useCreateSpotHoverStore } from "./spotHover";
import { trackedSection } from "./trackedSection";
import type { MapCtx } from "./controller/useTrustPanelsWeb";

const Rail = trackedSection(NavRail);
const MapLayer = trackedSection(MapLayerSlot);
const MapStatus = trackedSection(MapStatusSection);
const Search = trackedSection(SearchSection);
const Chips = trackedSection(CategoryChips);
const Feed = trackedSection(FeedSection);
const Portals = trackedSection(PortalHost);
const Modals = trackedSection(ModalHost);
const Snackbar = trackedSection(SnackbarHost);

// Phones: map with the search and account buttons and the feed sheet over it. Wide screens:
// navigation rail, map with search and chips, feed and sheets in a right panel.
export function MapScreenView({ ctx }: { ctx: MapCtx }) {
  const panel = usePanelWidth();
  const [resizing, setResizing] = useState(false);
  const hover = useCreateSpotHoverStore();
  const { loadHoveredCard } = ctx;
  useEffect(() => loadHoveredCard(hover), [hover, loadHoveredCard]);
  const slide = usePanelSlide(panel, ctx.wide, () => ctx.mapRef.current?.resize());
  const style = ctx.wide ? slide.style : undefined;
  return (
    <SpotHoverContext.Provider value={hover}>
      <div
        className={`map-screen${ctx.wide ? " wide" : ""}${ctx.readOnlyGuest ? " guest" : ""}${ctx.placing ? " placing" : ""}${resizing ? " resizing" : ""}${slide.sliding ? " panel-sliding" : ""}`}
        style={style}
      >
        {ctx.wide ? <Rail ctx={ctx} /> : null}
        <MapLayer ctx={ctx} />
        <MapStatus ctx={ctx} />
        {ctx.wide ? <Search ctx={ctx} /> : null}
        <Chips ctx={ctx} />
        <div className="app-column" onAnimationEnd={slide.onAnimationEnd}>
          {!ctx.wide ? <Search ctx={ctx} /> : null}
          <Feed ctx={ctx} />
          <Portals ctx={ctx} />
        </div>
        {ctx.wide ? (
          <PanelResizer panel={panel} language={ctx.language} onDragChange={setResizing} onToggle={slide.toggle} />
        ) : null}
        <Modals ctx={ctx} />
        <Snackbar ctx={ctx} />
      </div>
    </SpotHoverContext.Provider>
  );
}
