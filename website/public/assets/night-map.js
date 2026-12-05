// The stage: a poster that moves from its first frame with no data, and the moment the
// live film takes over from it. Any failure simply keeps the poster.
import { foldCredit } from "./night-map-credit.js";
import { createFrame } from "./night-map-frame.js";
import { createPin } from "./night-map-pin.js";

const stage = document.querySelector("[data-map-stage]");

const start = () => {
  const READY_BUDGET = 30000;
  const DRIFT = 14000;
  const DRIFT_SCALE = 1.07;
  const SETTLE = 900;
  const SETTLE_EASING = "cubic-bezier(0.2, 0, 0, 1)";

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const host = stage.querySelector("[data-map]");
  const toggle = stage.querySelector("[data-map-toggle]");
  const poster = stage.querySelector(".film img");
  const cards = Object.fromEntries([...stage.querySelectorAll("[data-card]")].map((card) => [card.dataset.card, card]));
  const stepBar = stage.querySelector("[data-map-steps]");
  const firstCard = stage.querySelector("[data-card]");
  const frame = createFrame(stage, host);
  const pin = createPin(stage);

  // Tab time does not count: a hidden tab draws nothing, so it cannot get ready.
  const withinBudget = (promise) =>
    new Promise((resolve, reject) => {
      let left = READY_BUDGET;
      const clock = setInterval(() => {
        if (document.hidden) return;
        left -= 1000;
        if (left > 0) return;
        clearInterval(clock);
        reject(new Error("The map took too long"));
      }, 1000);
      promise.then(resolve, reject).finally(() => clearInterval(clock));
    });

  // Runs on the compositor and needs no data, so the page moves from its first frame.
  let drift = null;
  let settling = null;
  let pausedByVisitor = false;
  let onScreen = true;
  const applyPosterMotion = () => {
    const still = pausedByVisitor || !onScreen;
    if (still) drift?.pause();
    else drift?.play();
  };
  const startDrift = () => {
    if (drift || calm.matches) return;
    settling?.cancel();
    poster.style.transformOrigin = `50% ${frame.pinY()}px`;
    drift = poster.animate([{ transform: "none" }, { transform: `scale(${DRIFT_SCALE})` }], {
      duration: DRIFT,
      direction: "alternate",
      easing: "ease-in-out",
      iterations: Infinity,
    });
    applyPosterMotion();
  };
  const stopDrift = (duration) => {
    if (!drift) return;
    const { transform } = getComputedStyle(poster);
    drift.cancel();
    drift = null;
    if (duration) settling = poster.animate([{ transform }, { transform: "none" }], { duration, easing: SETTLE_EASING });
  };

  const placeStillCard = () => {
    const x = stage.getBoundingClientRect().width / 2;
    frame.placeCard(firstCard, x, frame.pinY());
    pin.place(x, frame.pinY(), frame.headScale());
    if (!firstCard.classList.contains("is-open")) pin.show(0, x, frame.pinY(), frame.headScale());
    firstCard.classList.add("is-open");
  };

  let film = null;
  let live = false;
  let gaveUp = false;
  const fallBack = () => {
    gaveUp = true;
    live = false;
    film?.remove();
    film = null;
    host.classList.remove("is-on");
    stepBar.hidden = true;
    for (const card of Object.values(cards)) card.classList.remove("is-open");
    placeStillCard();
    startDrift();
  };
  const sync = () => {
    if (!live) return;
    if (pausedByVisitor || !onScreen || calm.matches || document.hidden) film.halt();
    else film.play();
  };

  // The flights of the old view say nothing about the new one, so the poster comes back
  // until the film has walked them again. A change during that means one more walk.
  let restarting = false;
  let viewChanged = false;
  const restartFilm = async () => {
    if (restarting) return;
    restarting = true;
    live = false;
    host.classList.remove("is-on");
    stepBar.hidden = true;
    try {
      do {
        viewChanged = false;
        const walked = film.restart();
        placeStillCard();
        startDrift();
        await withinBudget(walked);
      } while (viewChanged);
    } catch {
      fallBack();
      return;
    } finally {
      restarting = false;
    }
    if (gaveUp) return;
    goLive();
  };
  frame.phone.addEventListener("change", () => {
    viewChanged = true;
    if (live) restartFilm();
  });
  const goLive = () => {
    live = true;
    host.classList.add("is-on");
    stepBar.hidden = false;
    stopDrift(pausedByVisitor ? 0 : SETTLE);
    sync();
  };

  const startFilm = async () => {
    const { createFilm } = await import("./night-map-film.js");
    if (gaveUp) return;
    viewChanged = false;
    film = createFilm({ frame, host, cards, pin, steps: [...stepBar.children], onLost: fallBack });
    if (!(await film.ready) || gaveUp) return;
    document.addEventListener("visibilitychange", sync);
    if (viewChanged) restartFilm();
    else goLive();
  };

  toggle.addEventListener("click", () => {
    pausedByVisitor = !pausedByVisitor;
    toggle.toggleAttribute("data-paused", pausedByVisitor);
    toggle.setAttribute("aria-label", pausedByVisitor ? toggle.dataset.play : toggle.dataset.pause);
    applyPosterMotion();
    sync();
  });
  calm.addEventListener("change", () => {
    toggle.hidden = calm.matches;
    if (calm.matches) stopDrift(0);
    else if (!live) startDrift();
    sync();
  });
  addEventListener("resize", () => {
    if (live) {
      film.resize();
      return;
    }
    placeStillCard();
    if (drift) poster.style.transformOrigin = `50% ${frame.pinY()}px`;
  });
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    applyPosterMotion();
    sync();
  }).observe(stage);
  placeStillCard();
  toggle.hidden = calm.matches;
  startDrift();
  const saving = navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType ?? "");
  const weak = (navigator.deviceMemory ?? 8) <= 2;
  if (calm.matches || saving || weak) return;

  // The poster and the text come first: the map only loads once the page has settled.
  const whenSettled = (run) => (window.requestIdleCallback ?? setTimeout)(run, { timeout: 1500 });
  const whenVisible = (run) => {
    if (!document.hidden) {
      run();
      return;
    }
    document.addEventListener("visibilitychange", () => whenVisible(run), { once: true });
  };
  const begin = () => whenVisible(() => whenSettled(() => withinBudget(startFilm()).catch(fallBack)));
  if (document.readyState === "complete") begin();
  else addEventListener("load", begin, { once: true });
};

if (stage) {
  foldCredit(stage);
  start();
}
