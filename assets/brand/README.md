# Bespotted brand assets

`website/public/brand-mark.svg` is the single source of the logo: the
hand-drawn B with the slanted stem, cleaned into smooth curves without changing
its shape. Every other icon is generated from it, so there is one glyph
everywhere. Use the saturated purple mark on light backgrounds and the
light-lavender inverse on dark or purple backgrounds.

Core palette:

- deep navy: `#2F3654`
- saturated purple: `#4A18AE`
- light lavender: `#B39FEF`
- lavender mist: `#E8E9FA`

Do not use the retired green map pin as the primary logo. Keep the mark flat,
preserve its proportions, and leave clear space around it. The Android adaptive
foreground keeps the whole mark inside the 66 dp safe circle.

Browser tabs use `website/public/favicon.svg`: a tighter crop with the counter
of the B enlarged, so it stays open at 16 px. Use `brand-icon.svg` everywhere
the icon is shown larger.

The Play Store feature graphic has its text as Inter outlines, so the exported
PNG does not depend on the fonts installed on the machine.

After changing the source mark, run `npm run brand:generate`. It updates the
SVG templates in this folder, `website/public/brand-icon.svg`, the raster
exports in `assets/`, and the web app copies and icons in `webapp/public/`.
