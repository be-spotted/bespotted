(() => {
  const storageKey = "bespotted-theme";
  const languageStorageKey = "bespotted-language";
  const root = document.documentElement;
  const pageLanguage = root.lang === "en" ? "en" : "pl";

  let savedLanguage = null;
  try {
    const storedLanguage = localStorage.getItem(languageStorageKey);
    savedLanguage = storedLanguage === "en" || storedLanguage === "pl"
      ? storedLanguage
      : null;
  } catch {
    savedLanguage = null;
  }

  const browserLanguage = (navigator.languages?.[0] ?? navigator.language ?? "en")
    .toLowerCase();
  const isPolishHomepage = pageLanguage === "pl"
    && (location.pathname === "/" || location.pathname === "/index.html");
  // Crawlers render with an English browser language. Redirecting them makes
  // Google treat "/" as a copy of "/en/", so they read each page as served.
  const isCrawler = /bot|crawl|spider|slurp|inspectiontool|lighthouse/i
    .test(navigator.userAgent ?? "");
  const prefersEnglish = savedLanguage === "en"
    || (savedLanguage === null && !isCrawler && !browserLanguage.startsWith("pl"));
  if (isPolishHomepage && prefersEnglish) {
    const englishUrl = new URL("/en/", location.href);
    englishUrl.search = location.search;
    englishUrl.hash = location.hash;
    location.replace(englishUrl);
    return;
  }

  let savedTheme = "dark";
  try {
    savedTheme = localStorage.getItem(storageKey) === "light" ? "light" : "dark";
  } catch {
    savedTheme = "dark";
  }
  if ("themeLock" in root.dataset) savedTheme = "dark";

  const applyTheme = (theme) => {
    const isLight = theme === "light";
    const themeCopy = pageLanguage === "pl"
      ? {
          dark: "Ciemny",
          light: "Jasny",
          useDark: "Włącz ciemny motyw",
          useLight: "Włącz jasny motyw",
        }
      : {
          dark: "Dark",
          light: "Light",
          useDark: "Use dark theme",
          useLight: "Use light theme",
        };
    root.dataset.theme = isLight ? "light" : "dark";

    const themeColor = document.querySelector('meta[name="theme-color"]');
    const styleGuideColor = getComputedStyle(document.body ?? root)
      .getPropertyValue("--browser-theme")
      .trim();
    if (styleGuideColor) themeColor?.setAttribute("content", styleGuideColor);

    for (const mark of document.querySelectorAll("[data-brand-mark]")) {
      if (!(mark instanceof HTMLImageElement)) continue;
      const source = "/brand-icon.svg";
      if (mark.getAttribute("src") !== source) mark.setAttribute("src", source);
    }
    for (const icon of document.querySelectorAll("[data-brand-icon]")) {
      if (icon instanceof HTMLLinkElement) icon.setAttribute("href", "/favicon.svg");
    }

    const toggle = document.querySelector("[data-theme-toggle]");
    const label = document.querySelector("[data-theme-label]");
    if (toggle instanceof HTMLButtonElement) {
      toggle.hidden = false;
      toggle.setAttribute("aria-label", isLight ? themeCopy.useDark : themeCopy.useLight);
      toggle.setAttribute("aria-pressed", String(isLight));
    }
    if (label) label.textContent = isLight ? themeCopy.dark : themeCopy.light;
  };

  applyTheme(savedTheme);

  document.addEventListener("DOMContentLoaded", () => {
    applyTheme(root.dataset.theme ?? savedTheme);

    for (const languageChoice of document.querySelectorAll("[data-language-choice]")) {
      languageChoice.addEventListener("click", () => {
        const selectedLanguage = languageChoice.getAttribute("data-language-choice");
        if (selectedLanguage !== "en" && selectedLanguage !== "pl") return;
        try {
          localStorage.setItem(languageStorageKey, selectedLanguage);
        } catch {
          // Navigation still uses the explicitly selected language route.
        }
      });
    }

    document.querySelector("[data-theme-toggle]")?.addEventListener("click", () => {
      const nextTheme = root.dataset.theme === "light" ? "dark" : "light";
      applyTheme(nextTheme);
      try {
        localStorage.setItem(storageKey, nextTheme);
      } catch {
        // The selected theme still applies for the current page view.
      }
    });
  });
})();
