// Runs in the page before the app (Page.addScriptToEvaluateOnNewDocument).
// Each milestone is stamped at the frame that first shows it.
export const PAGE_PROBE = `(() => {
  const perf = (window.__perf = { marks: {}, longTasks: [], lcp: 0, cls: 0, events: [] });
  const observe = (type, onEntry, extra) => {
    try {
      new PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ type, buffered: true, ...extra });
    } catch {}
  };
  observe("longtask", (e) => perf.longTasks.push([Math.round(e.startTime), Math.round(e.duration)]));
  observe("largest-contentful-paint", (e) => { perf.lcp = Math.round(e.startTime); });
  observe("layout-shift", (e) => { if (!e.hadRecentInput) perf.cls += e.value; });
  observe("paint", (e) => { perf.marks[e.name] = Math.round(e.startTime); });
  observe("event", (e) => {
    if (e.interactionId) perf.events.push({ name: e.name, start: Math.round(e.startTime), duration: e.duration,
      processing: Math.round(e.processingEnd - e.processingStart), delay: Math.round(e.processingStart - e.startTime) });
  }, { durationThreshold: 16 });
  const visible = (el) => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
  const checks = {
    splashGone: () => { const s = document.getElementById("boot-splash"); return document.readyState !== "loading" && (!s || s.hidden); },
    skeleton: () => visible(document.querySelector(".post-skeleton")),
    feedRow: () => [...document.querySelectorAll(".post-row, .feed-card-open")].some(visible),
    mapCanvas: () => visible(document.querySelector(".maplibregl-canvas")),
    mapPin: () => document.querySelector(".maplibregl-marker") !== null,
  };
  const scan = () => {
    for (const [name, test] of Object.entries(checks)) {
      if (perf.marks[name] !== undefined) continue;
      let ok = false; try { ok = test(); } catch {}
      if (ok) { perf.marks[name] = -1; requestAnimationFrame((t) => { perf.marks[name] = Math.round(t); }); }
    }
  };
  new MutationObserver(scan).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class"] });
  const timer = setInterval(scan, 50);
  setTimeout(() => clearInterval(timer), 60000);
})();`;

// Reads the probe's numbers: total blocking time counts the part of each long
// task over 50 ms, from navigation start until the given moment.
export const READ_PROBE = `(() => {
  const perf = window.__perf;
  const nav = performance.getEntriesByType("navigation")[0];
  const until = perf.marks.feedRow > 0 ? perf.marks.feedRow : performance.now();
  const blocking = perf.longTasks.filter(([start]) => start < until).reduce((sum, [, d]) => sum + Math.max(0, d - 50), 0);
  const longest = perf.longTasks.reduce((max, [, d]) => Math.max(max, d), 0);
  return {
    ttfb: Math.round(nav.responseStart), domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
    fcp: perf.marks["first-contentful-paint"] ?? null, lcp: perf.lcp,
    splashGone: perf.marks.splashGone ?? null, skeleton: perf.marks.skeleton ?? null,
    feedRow: perf.marks.feedRow ?? null, mapCanvas: perf.marks.mapCanvas ?? null, mapPin: perf.marks.mapPin ?? null,
    cls: Math.round(perf.cls * 1000) / 1000, tbtToFeed: Math.round(blocking), longTasks: perf.longTasks.length, longestTask: longest,
    jsHeapMb: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e5) / 10 : null,
  };
})()`;
