// Counts React commits and the components that rendered in them, through the
// DevTools hook React calls on every commit (also in production builds).
// A component counts when it ran this commit (PerformedWork) or mounted; a
// subtree React did not touch keeps its old child fiber and is skipped.
export const RENDER_PROBE = `(() => {
  const stats = (window.__renders = { commits: 0, components: 0 });
  const COMPONENT_TAGS = new Set([0, 1, 11, 15]);
  const PERFORMED_WORK = 1;
  const walk = (fiber) => {
    if (fiber.alternate && fiber.child === fiber.alternate.child) return;
    for (let child = fiber.child; child; child = child.sibling) {
      if (COMPONENT_TAGS.has(child.tag) && (!child.alternate || (child.flags & PERFORMED_WORK))) stats.components += 1;
      walk(child);
    }
  };
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    renderers: new Map(),
    supportsFiber: true,
    isDisabled: false,
    inject(renderer) { const id = this.renderers.size + 1; this.renderers.set(id, renderer); return id; },
    checkDCE() {},
    onScheduleFiberRoot() {},
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    onCommitFiberRoot(_id, root) {
      stats.commits += 1;
      try { walk(root.current); } catch {}
    },
  };
})();`;

// Finds a point on the map where a pin is, through the map controls the
// screen keeps (read from React's props): taps there open that pin.
export const FIND_PIN = `(() => {
  const host = document.querySelector(".map-view");
  if (!host) return null;
  const key = Object.keys(host).find((name) => name.startsWith("__reactFiber$"));
  let fiber = key ? host[key] : null;
  while (fiber && !fiber.memoizedProps?.ctx?.mapRef) fiber = fiber.return;
  const controls = fiber?.memoizedProps.ctx.mapRef.current;
  if (!controls) return null;
  const free = (x, y) => document.elementFromPoint(x, y)?.classList.contains("maplibregl-canvas");
  for (let y = 90; y < innerHeight - 60; y += 12) {
    for (let x = 20; x < innerWidth - 20; x += 12) {
      if (free(x, y) && controls.queryFeaturesNear([x, y], 1).length) return { x, y };
    }
  }
  return null;
})()`;
