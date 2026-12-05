// Starts the map's files (listed by the build in a meta tag) at low priority.
// As a classic script at the end of the body it runs only once the
// stylesheets are in, so the map never takes bandwidth from the first paint.
(function () {
  try {
    var meta = document.querySelector('meta[name="bespotted-map-preload"]');
    if (!meta || window.location.pathname === "/sso-callback") return;
    meta.content.split(" ").forEach(function (href) {
      if (!/^\/assets\/[\w.-]+\.m?js$/.test(href)) return;
      var link = document.createElement("link");
      link.rel = "modulepreload";
      link.href = href;
      link.setAttribute("fetchpriority", "low");
      if (!/\.mjs$/.test(href)) link.crossOrigin = "";
      document.head.appendChild(link);
    });
  } catch (e) {}
})();
