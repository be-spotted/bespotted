// Where things sit on the stage. The poster is the film's first frame at this size, so
// the poster, the still card and the live map all share this geometry.
const POSTER = { desktop: [1920, 1100], phone: [390, 780] };
const PIN_Y = { desktop: 0.35, phone: 0.295 };
const MAP_SHARE = { desktop: 0.66, phone: 0.6 };
const HEAD_SCALE = { desktop: 0.92, phone: 0.8 };
// A pin's drawing, at scale 1. The map's images and the open pin share it.
export const PIN = { WIDTH: 64, HEIGHT: 81, TIP: 73, MIDDLE: 40, DISK: 25, RING: 23, RING_WIDTH: 3, FACE: 18.5 };
export const ACTIVE_SCALE = 1;
const CARD_GAP = 16;
const EDGE = 16;
const NAV_HEIGHT = 84;
// Where the fades over the map get too dark for a pin, from the top of the stage.
const TOP_FADE = { desktop: 88, phone: 76 };
const BOTTOM_FADE = { desktop: 0.5, phone: 0.5 };
const clamp = (value, low, high) => Math.min(Math.max(low, value), high);

export const createFrame = (stage, host) => {
  const phone = matchMedia("(max-width: 700px)");
  const view = () => (phone.matches ? "phone" : "desktop");
  const posterScale = () => {
    const { width, height } = stage.getBoundingClientRect();
    const [posterWidth, posterHeight] = POSTER[view()];
    return Math.max(width / posterWidth, height / posterHeight);
  };
  const pinY = () => PIN_Y[view()] * POSTER[view()][1] * posterScale();
  // Grows with the poster on wide screens, so the map keeps the poster's framing.
  const fitMap = () => {
    host.style.height = `${MAP_SHARE[view()] * POSTER[view()][1] * posterScale()}px`;
  };
  // The pins are map images that grow with the poster on wide screens.
  const headScale = () => HEAD_SCALE[view()] * posterScale();
  const headMiddle = (pinTop) => pinTop - PIN.MIDDLE * headScale() * ACTIVE_SCALE;
  const placeCard = (card, pinX, pinTop) => {
    const stageWidth = stage.getBoundingClientRect().width;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const beside = PIN.DISK * headScale() * ACTIVE_SCALE + CARD_GAP;
    const middle = headMiddle(pinTop);
    let x = pinX + beside;
    if (phone.matches) {
      x = pinX - width / 2;
    } else if (x + width > stageWidth - EDGE) {
      x = pinX - beside - width;
    }
    x = Math.round(clamp(x, EDGE, stageWidth - width - EDGE));
    const y = Math.round(phone.matches ? pinTop + CARD_GAP : Math.max(NAV_HEIGHT, middle - height / 2));
    // The card grows out of its pin.
    card.style.setProperty("--from-x", `${Math.round(pinX - x)}px`);
    card.style.setProperty("--from-y", `${Math.round((phone.matches ? pinTop : middle) - y)}px`);
    card.style.setProperty("--x", `${x}px`);
    card.style.setProperty("--y", `${y}px`);
  };
  return {
    phone,
    view,
    posterScale,
    pinY,
    fitMap,
    placeCard,
    headScale,
    headMiddle,
    cardFootprint: (card) => {
      const box = card.getBoundingClientRect();
      const stageBox = stage.getBoundingClientRect();
      return {
        left: box.left - stageBox.left,
        right: box.right - stageBox.left,
        top: box.top - stageBox.top,
        bottom: box.bottom - stageBox.top,
      };
    },
    topEdge: () => TOP_FADE[view()],
    bottomEdge: () => BOTTOM_FADE[view()] * stage.getBoundingClientRect().height,
  };
};
