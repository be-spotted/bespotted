const splash = () => document.getElementById("boot-splash");

export function setBootSplashVisible(visible: boolean) {
  const element = splash();
  if (!element) return;
  element.hidden = !visible;
  if (!visible) element.removeAttribute("data-stuck");
}

export function failBootSplash() {
  const element = splash();
  if (!element) return;
  element.hidden = false;
  element.setAttribute("data-stuck", "");
}
