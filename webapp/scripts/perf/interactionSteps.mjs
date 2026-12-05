// The interactions the budgets cover. `target` is the control a person taps,
// `ready` is the state that counts as the answer, `next` how to get back.
// Selectors and labels follow the English UI (headless Chromium is en-US).
const label = (text) => `text=${text}`;
const dialog = (text) => `.sheet-layer[aria-label="${text}"]`;
const row = (viewport) => (viewport === "phone" ? ".feed-card-open" : ".post-row .post-body");

export function interactionSteps({ viewport, signedIn }) {
  const phone = viewport === "phone";
  const steps = [
    { name: "open post", target: row(viewport), ready: ".detail-sheet .detail-body" },
    { name: "back from post", target: label("Close post"), ready: `!.detail-sheet` },
    { name: "open post again", target: row(viewport), ready: ".detail-sheet .detail-body" },
    { name: "open profile from post", target: ".detail-sheet .detail-author-row", ready: ".profile-sheet" },
    { name: "back from profile", key: "Escape", ready: "!.profile-sheet" },
    { name: "close post", key: "Escape", ready: "!.detail-sheet" },
    { name: "switch feed to events", target: `${phone ? ".feed-switcher-option" : ".category-chip"}:nth-of-type(2)`, ready: "!.post-skeleton" },
    { name: "switch feed back", target: `${phone ? ".feed-switcher-option" : ".category-chip"}:nth-of-type(1)`, ready: "!.post-skeleton" },
    { name: "open search", target: label("Search"), ready: ".search-input" },
    { name: "type in search", type: "plac", ready: ".search-input ~ * [role=option], [role=listbox] [role=option]" },
    { name: "close search", key: "Escape", ready: "!.search-input:focus" },
    { name: "open settings", target: label("Settings"), ready: dialog("Settings") },
    { name: "close settings", key: "Escape", ready: `!${dialog("Settings")}` },
  ];
  if (!signedIn) {
    steps.push({ name: "new spot asks to sign in", target: label("New spot"), ready: ".auth-modal-layer" });
    steps.push({ name: "close sign-in prompt", key: "Escape", ready: "!.auth-modal-layer" });
    return steps;
  }
  return steps.concat([
    { name: "like (write blocked)", target: ".post-action.tone-like", ready: ".post-action.tone-like[aria-pressed=true], .post-action.tone-like.active" },
    { name: "open composer", target: label("New spot"), ready: ".sheet-layer textarea" },
    { name: "close composer", key: "Escape", ready: "!.sheet-layer textarea" },
    { name: "open notifications", target: label("Notifications"), ready: dialog("Notifications") },
    { name: "close notifications", key: "Escape", ready: `!${dialog("Notifications")}` },
    { name: "open messages", target: label("Messages"), ready: dialog("Messages") },
    { name: "close messages", key: "Escape", ready: `!${dialog("Messages")}` },
  ]);
}

// Installed in the page: resolves with the frame time at which `ready` first
// holds. A leading "!" waits for the selector to be gone or hidden.
export const READY_HELPER = `window.__ready = (spec, timeoutMs) => new Promise((resolve) => {
  const negate = spec.startsWith("!");
  const selector = negate ? spec.slice(1) : spec;
  const shown = () => [...document.querySelectorAll(selector)].some((el) => {
    const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight;
  });
  const holds = () => { try { return negate ? !shown() : shown(); } catch { return false; } };
  let done = false;
  const finish = (value) => { if (done) return; done = true; observer.disconnect(); clearInterval(timer); resolve(value); };
  const check = () => { if (!done && holds()) requestAnimationFrame((t) => finish(Math.round(t))); };
  const observer = new MutationObserver(check);
  observer.observe(document, { subtree: true, childList: true, attributes: true });
  const timer = setInterval(check, 30);
  setTimeout(() => finish(null), timeoutMs);
  check();
});`;
