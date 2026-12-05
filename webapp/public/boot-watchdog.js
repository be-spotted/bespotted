(function () {
  var splash = document.getElementById("boot-splash");
  if (!splash) return;
  var en = document.documentElement.lang === "en";
  splash.setAttribute("aria-label", en ? "Loading" : "Ładowanie");
  splash.querySelector("p").textContent = en ? "Bespotted could not start." : "Nie udało się uruchomić Bespotted.";
  var button = splash.querySelector("button");
  button.textContent = en ? "Reload" : "Odśwież";
  button.onclick = function () { location.reload(); };
  var since = 0;
  setInterval(function () {
    if (splash.hidden) { since = 0; return; }
    if (!since) since = Date.now();
    if (Date.now() - since >= 45000) splash.setAttribute("data-stuck", "");
  }, 1000);
})();
