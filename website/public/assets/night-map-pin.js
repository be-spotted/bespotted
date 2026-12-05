// The open stop's pin, drawn over the map. The camera turns around this point during a
// hold, so nothing moves under it, and as an element it can animate and sweep its ring.
import { ACTIVE_SCALE, PIN } from "./night-map-frame.js";
import { STOPS } from "./night-map-tour.js";

export const PIN_LEAVE = 320;
const X = PIN.WIDTH / 2;
const Y = PIN.TIP - PIN.MIDDLE;
const MASK = "M17.06 13C15.2 13 13.64 14.33 13.24 16.1C12.29 15.69 11.42 15.8 10.76 16.09C10.35 14.31 8.79 13 6.94 13C4.77 13 3 14.79 3 17C3 19.21 4.77 21 6.94 21C9 21 10.68 19.38 10.84 17.32C11.18 17.08 12.07 16.63 13.16 17.34C13.34 19.39 15 21 17.06 21C19.23 21 21 19.21 21 17C21 14.79 19.23 13 17.06 13M6.94 19.86C5.38 19.86 4.13 18.58 4.13 17S5.39 14.14 6.94 14.14C8.5 14.14 9.75 15.42 9.75 17S8.5 19.86 6.94 19.86M17.06 19.86C15.5 19.86 14.25 18.58 14.25 17S15.5 14.14 17.06 14.14C18.62 14.14 19.88 15.42 19.88 17S18.61 19.86 17.06 19.86M22 10.5H2V12H22V10.5M15.53 2.63C15.31 2.14 14.75 1.88 14.22 2.05L12 2.79L9.77 2.05L9.72 2.04C9.19 1.89 8.63 2.17 8.43 2.68L6 9H18L15.56 2.68L15.53 2.63Z";

const faceOf = (face) => {
  if (face === "anon") {
    return `<circle class="pin-face is-anon" cx="${X}" cy="${Y}" r="${PIN.FACE}"/><path class="pin-mask" transform="translate(${X - 13.5} ${Y - 13.5}) scale(1.125)" d="${MASK}"/>`;
  }
  const kind = face.includes(":") ? "is-time" : "is-person";
  return `<circle class="pin-face ${kind}" cx="${X}" cy="${Y}" r="${PIN.FACE}"/><text class="pin-text ${kind}" x="${X}" y="${Y + 0.5}">${face}</text>`;
};

// The same drawing as the hub the map draws, so the swap between them cannot be seen.
const HUB = 46;
const hubOf = ({ photo, count }) => {
  const left = X - HUB / 2;
  const top = PIN.TIP - 8 - HUB;
  return `<svg viewBox="0 0 ${PIN.WIDTH} ${PIN.HEIGHT}"><defs><clipPath id="hub-clip"><rect x="${left + 2}" y="${top + 2}" width="${HUB - 4}" height="${HUB - 4}" rx="9"/></clipPath></defs><path class="hub-edge" d="M${X - 6} ${top + HUB - 1}L${X + 6} ${top + HUB - 1}L${X} ${PIN.TIP}Z"/><rect class="hub-edge" x="${left}" y="${top}" width="${HUB}" height="${HUB}" rx="11"/>${photo ? `<image href="${photo}" x="${left + 2}" y="${top + 2}" width="${HUB - 4}" height="${HUB - 4}" clip-path="url(#hub-clip)"/><g class="pin-badge is-hub"><circle cx="${left + HUB - 3}" cy="${top + 4}" r="9"/><text x="${left + HUB - 3}" y="${top + 4.5}">${count}</text></g>` : `<rect class="hub-fill" x="${left + 2}" y="${top + 2}" width="${HUB - 4}" height="${HUB - 4}" rx="9"/><text class="hub-number" x="${X}" y="${top + HUB / 2 + 1}">${count}</text>`}</svg>`;
};

const svgOf = ({ face, replies }) => `<svg viewBox="0 0 ${PIN.WIDTH} ${PIN.HEIGHT}">
<path class="pin-stem" d="M${X - 6} ${Y + PIN.DISK - 4}L${X + 6} ${Y + PIN.DISK - 4}L${X} ${PIN.TIP}Z"/>
<circle class="pin-disk" cx="${X}" cy="${Y}" r="${PIN.DISK}"/>
<circle class="pin-track" cx="${X}" cy="${Y}" r="${PIN.RING}"/>
<circle class="pin-ring" cx="${X}" cy="${Y}" r="${PIN.RING}" pathLength="100" transform="rotate(-90 ${X} ${Y})"/>
${faceOf(face)}
<g class="pin-badge"><circle cx="${X + 21}" cy="${Y - 21}" r="9.5"/><circle class="pin-badge-fill" cx="${X + 21}" cy="${Y - 21}" r="8"/><text x="${X + 21}" y="${Y - 20.5}">${replies}</text></g>
</svg>`;

export const createPin = (stage) => {
  const root = document.createElement("div");
  root.className = "map-pin";
  root.setAttribute("aria-hidden", "true");
  stage.append(root);
  const place = (x, y, headScale) => {
    root.style.setProperty("--x", `${x}px`);
    root.style.setProperty("--y", `${y}px`);
    root.style.setProperty("--pin-width", `${PIN.WIDTH * headScale * ACTIVE_SCALE}px`);
  };
  let shown = null;
  let leaving = 0;
  let afterLeaving = null;
  // A hand-over that gets interrupted still has to tell its caller it is over.
  const finishLeaving = () => {
    clearTimeout(leaving);
    const done = afterLeaving;
    afterLeaving = null;
    done?.();
  };
  return {
    place,
    // The pin starts exactly on top of the map's own drawing, then grows from its tip.
    show: (i, x, y, headScale) => {
      finishLeaving();
      place(x, y, headScale);
      if (shown === i && root.classList.contains("is-open")) return;
      const { kind, head } = STOPS[i];
      shown = i;
      root.classList.remove("is-open");
      root.innerHTML = head.count ? hubOf(head) : svgOf(head);
      root.dataset.kind = kind;
      root.classList.toggle("is-hub", Boolean(head.count));
      root.style.setProperty("--life", String(head.life));
      root.style.setProperty("--open", head.count ? "1.75" : "1.14");
      root.classList.add("is-on");
      root.getBoundingClientRect();
      root.classList.add("is-open");
    },
    // It shrinks back first, and only then hands over to the map, one frame later.
    hide: (done) => {
      finishLeaving();
      afterLeaving = done ?? null;
      root.classList.remove("is-open");
      leaving = setTimeout(() => {
        finishLeaving();
        shown = null;
        requestAnimationFrame(() => {
          if (shown === null) root.classList.remove("is-on");
        });
      }, PIN_LEAVE);
    },
  };
};
