// The signed-in app must not run inside another site's frame, where a page
// on top could trick a click on hide, ban or delete. Headers come from the host.
if (window.self !== window.top) {
  document.documentElement.style.display = "none";
  try {
    window.top.location.href = window.location.href;
  } catch (e) {}
}
try {
  var mode = (JSON.parse(localStorage.getItem("bespotted.settings.v2") || "{}").themeMode) || "oled";
  var systemDark = matchMedia("(prefers-color-scheme: dark)").matches;
  if (mode === "system") mode = systemDark ? "dark" : "light";
  if (mode === "light" || mode === "dark") document.documentElement.className = "splash-" + mode;
  // The browser bar takes the canvas the splash paints, until theme.tsx sets it.
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).backgroundColor;
} catch (e) {}
// The saved language first, then the browser's, as defaultAppLanguage in
// webapp/src/i18n. The boot splash label reads it from <html lang>.
try {
  var language;
  try {
    language = JSON.parse(localStorage.getItem("bespotted.settings.v2") || "{}").language;
  } catch (e) {}
  if (language !== "pl" && language !== "en") {
    language = /^pl\b/i.test(navigator.language || "") ? "pl" : "en";
  }
  document.documentElement.lang = language;
} catch (e) {}
// Start the map style and tile index downloads before the app bundle arrives.
// Same URLs as MAP_PROVIDERS in src/lib/config.ts. The style names its tile
// index and OpenFreeMap moves it, so the one it last named comes first
// (mapStyleSource.ts stores it).
try {
  if (window.location.pathname !== "/sso-callback") {
    var tiles = "https://tiles.openfreemap.org/";
    var index = tiles + "backup_planet";
    try {
      var stored = localStorage.getItem("bespotted.mapTileIndex.v1");
      if (stored && stored.indexOf(tiles) === 0) index = stored;
    } catch (e) {}
    [tiles + "styles/" + (mode === "light" ? "liberty" : "dark"), index].forEach(function (href) {
      var link = document.createElement("link");
      link.rel = "preload";
      link.as = "fetch";
      link.crossOrigin = "anonymous";
      link.href = href;
      document.head.appendChild(link);
    });
  }
} catch (e) {}
