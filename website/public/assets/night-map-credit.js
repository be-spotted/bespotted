// The map credit must be readable without a click, so it shows on load. After five
// seconds it folds into the "i" button, which is as far as OpenStreetMap's attribution
// guidelines let a credit hide. Without this script it simply stays open.
const OPEN_FOR = 5000;

export const foldCredit = (stage) => {
  const credit = stage.querySelector("[data-map-credit]");
  const button = stage.querySelector("[data-map-info]");
  if (!credit || !button) return;
  const set = (open) => {
    credit.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
  };
  const timer = setTimeout(() => {
    if (!credit.matches(":hover, :focus-within")) set(false);
  }, OPEN_FOR);
  button.addEventListener("click", () => {
    clearTimeout(timer);
    set(credit.hidden);
  });
  button.hidden = false;
};
