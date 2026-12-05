// Colours that stay the same in every theme, as on the web. Component files
// never write a colour literal (tests/native-theme-colors.test.mjs); a colour
// is a theme role from useUiTheme() or one of these.

// A photo or video always sits on black with white controls on a dark shade
// (photoViewer.css, spotDetail.css .post-carousel, composer.css
// .composer-picture), so it reads the same over any picture.
export const mediaColors = {
  backdrop: "#000000",
  onMedia: "#ffffff",
  control: "rgba(0, 0, 0, 0.5)",
  countBadge: "rgba(0, 0, 0, 0.6)",
  carouselDots: "rgba(0, 0, 0, 0.45)",
  carouselDot: "rgba(255, 255, 255, 0.5)",
  photoShade: "rgba(0, 0, 0, 0.62)",
  statusShade: "rgba(0, 0, 0, 0.66)",
  progressTrack: "rgba(255, 255, 255, 0.25)",
  failed: "rgba(255, 255, 255, 0.6)",
} as const;

// auth.css .google-sign-in-button: Google's own colours, which a third-party
// sign-in control keeps.
export const googleColors = {
  border: "#dadce0",
  fill: "#ffffff",
  pressed: "#f1f3f4",
  text: "#3c4043",
  spinner: "#5f6368",
} as const;

// maplibre-gl's own control icons over the map: the compass needle in the app
// theme (shell.css inverts and dims it on dark) and the sources "i" in the
// map's tone, at 70%.
export const mapControlColors = {
  needle: { dark: "#bcbcbc", light: "#333333" },
  needleSouth: { dark: "#2f2f2f", light: "#cccccc" },
  sourcesGlyph: { dark: "rgba(255, 255, 255, 0.7)", light: "rgba(0, 0, 0, 0.7)" },
  sourcesOpen: { dark: "rgba(255, 255, 255, 0.05)", light: "rgba(0, 0, 0, 0.05)" },
} as const;
