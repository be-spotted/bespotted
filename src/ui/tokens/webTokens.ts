// Native twins of webapp/src/styles/tokens.css, by role. A web token
// `--bs-text-primary` in a theme block is `colors[theme].textPrimary`; a scale
// token keeps its group (`--bs-space-3` is `space[3]`, `--bs-text-title` is
// `type.title`). tests/ui-tokens-parity.test.mjs fails when a web token has no
// twin here or a value differs.

export type UiThemeName = "oled" | "dark" | "light";

export type ColorRoles = {
  canvas: string;
  surface: string;
  surfaceRaised: string;
  surfaceHover: string;
  navCurrent: string;
  glass: string;
  scrim: string;
  border: string;
  borderStrong: string;
  panelEdge: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  accent: string;
  onAccent: string;
  focus: string;
  actionPrimary: string;
  actionPrimaryPressed: string;
  onActionPrimary: string;
  meetup: string;
  onMeetup: string;
  meetupStrong: string;
  park: string;
  like: string;
  danger: string;
};

export const colors: Record<UiThemeName, ColorRoles> = {
  oled: {
    canvas: "#000000",
    surface: "#0a0a0f",
    surfaceRaised: "#13131b",
    surfaceHover: "#1a1a24",
    navCurrent: "#13131b",
    glass: "rgba(19, 19, 27, 0.92)",
    scrim: "rgba(0, 0, 0, 0.6)",
    border: "#22222e",
    borderStrong: "#3a3a48",
    panelEdge: "transparent",
    textPrimary: "#ecebf7",
    textSecondary: "#9a9cb5",
    textTertiary: "#8385a3",
    accent: "#b39fef",
    onAccent: "#120b2b",
    focus: "#b39fef",
    actionPrimary: "#4a18ae",
    actionPrimaryPressed: "#3b1390",
    onActionPrimary: "#ffffff",
    meetup: "#f2b866",
    onMeetup: "#2a1a00",
    meetupStrong: "#f2b866",
    park: "#7fc79b",
    like: "#f4718f",
    danger: "#ffb4ab",
  },
  dark: {
    canvas: "#20243a",
    surface: "#262b44",
    surfaceRaised: "#2f3654",
    surfaceHover: "#394160",
    navCurrent: "#2f3654",
    glass: "rgba(47, 54, 84, 0.92)",
    scrim: "rgba(10, 12, 24, 0.6)",
    border: "#444b6a",
    borderStrong: "#5e5b70",
    panelEdge: "#6c76a6",
    textPrimary: "#f0eff8",
    textSecondary: "#c3c1d4",
    textTertiary: "#b2afc5",
    accent: "#b39fef",
    onAccent: "#120b2b",
    focus: "#b39fef",
    actionPrimary: "#4a18ae",
    actionPrimaryPressed: "#3b1390",
    onActionPrimary: "#ffffff",
    meetup: "#f2b866",
    onMeetup: "#2a1a00",
    meetupStrong: "#f2b866",
    park: "#8fd3a8",
    like: "#f9a0b5",
    danger: "#ffb4ab",
  },
  light: {
    canvas: "#f9f7fc",
    surface: "#f3f0fa",
    surfaceRaised: "#ffffff",
    surfaceHover: "#eeeaf8",
    navCurrent: "#dcd1f5",
    glass: "rgba(255, 255, 255, 0.92)",
    scrim: "rgba(37, 35, 51, 0.4)",
    border: "#e2dfec",
    borderStrong: "#cac7d5",
    panelEdge: "#e2dfec",
    textPrimary: "#252333",
    textSecondary: "#55526a",
    textTertiary: "#6b6880",
    accent: "#4a18ae",
    onAccent: "#ffffff",
    focus: "#4a18ae",
    actionPrimary: "#4a18ae",
    actionPrimaryPressed: "#3b1390",
    onActionPrimary: "#ffffff",
    meetup: "#f2b866",
    onMeetup: "#2a1a00",
    meetupStrong: "#8f5600",
    park: "#2e7d5b",
    like: "#c2185b",
    danger: "#b3261e",
  },
};

// Map notes are light in every theme. Map labels are glass in the map's tone:
// dark on a dark map, the *Light twins on a light map.
export const mapColors = {
  mapCard: "#f5f5f7",
  onMapCard: "#16161d",
  mapCardLine: "#dcdce4",
  mapLabel: "rgba(19, 19, 27, 0.92)",
  onMapLabel: "#ecebf7",
  mapLabelLine: "#3a3a48",
  mapLabelLight: "rgba(255, 255, 255, 0.92)",
  onMapLabelLight: "#252333",
  mapLabelLineLight: "#cac7d5",
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64 } as const;

export const radius = { sm: 8, md: 12, lg: 16, sheet: 20, pill: 999 } as const;

export type TypeStyle = {
  fontSize: number;
  lineHeight: number;
  fontWeight: "400" | "500" | "600" | "700" | "800";
};

export const type = {
  title: { fontSize: 20, lineHeight: 24, fontWeight: "800" },
  section: { fontSize: 17, lineHeight: 22, fontWeight: "700" },
  nav: { fontSize: 12, lineHeight: 16, fontWeight: "400" },
  body: { fontSize: 15, lineHeight: 20, fontWeight: "400" },
  lead: { fontSize: 17, lineHeight: 24, fontWeight: "400" },
  label: { fontSize: 13, lineHeight: 16, fontWeight: "600" },
  caption: { fontSize: 13, lineHeight: 16, fontWeight: "400" },
  button: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
} as const satisfies Record<string, TypeStyle>;

export const duration = { fast: 140, base: 220, slow: 320 } as const;

// cubic-bezier control points of --bs-ease.
export const ease = [0.2, 0, 0, 1] as const;

export const layout = { railWidth: 108, panelWidth: 440, targetMin: 44 } as const;

// The one focus ring, drawn in the theme's `focus` colour.
export const focusRing = { width: 2 } as const;

export type ShadowToken = { offsetX: number; offsetY: number; blur: number; color: string };

export const mapNoteShadow: ShadowToken = { offsetX: 0, offsetY: 2, blur: 5, color: "rgba(0, 0, 0, 0.55)" };

// Web tokens with no native twin, and why.
export const webOnlyTokens = {
  "--bs-font": "native text uses the platform system font, which is what system-ui picks on the web",
} as const;

// Native only, not in tokens.css. A phone touch target is 48dp
// (docs/UI_GUIDELINES.md "Actions"); 44 is the touch web minimum.
export const nativeTargetMin = 48;

// Native only: the web draws these shadows as literals in its component CSS
// (dialogs.css, menu.css, layout.css). RN 0.85 takes the same CSS strings.
export const elevation = {
  dialog: "0 8px 28px rgba(0, 0, 0, 0.32)",
  menu: "0 4px 16px rgba(0, 0, 0, 0.3)",
  // shell.css .account-menu and moderation.css .feedback-note: what lies on
  // the map and not on a panel.
  mapPopup: "0 12px 32px rgba(0, 0, 0, 0.45)",
  toast: "0 8px 24px rgba(0, 0, 0, 0.5)",
  panel: "0 8px 24px rgba(0, 0, 0, 0.28)",
  bottomSheet: "0 -2px 12px rgba(0, 0, 0, 0.18)",
  // layout.css .map-primary-fab: the "+" over the map.
  primaryFab: "0 6px 18px rgba(74, 24, 174, 0.45)",
  // layout.css .map-pin-head: the searched place and the new post's pin.
  mapPin: "0 3px 8px rgba(0, 0, 0, 0.28)",
} as const;

export const shadowCss = (shadow: ShadowToken) =>
  `${shadow.offsetX}px ${shadow.offsetY}px ${shadow.blur}px ${shadow.color}`;
