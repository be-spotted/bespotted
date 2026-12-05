const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

/**
 * Tunes MapLibre and Mapbox Gestures dimensions for Android devices, especially
 * low-DPI touchscreens (where default 7dp span threshold easily triggers accidental
 * pinch-scale before circular 2-finger rotation gestures can register).
 */
const withMapLibreGestures = (config) => {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const patchScript = path.join(projectRoot, 'scripts', 'patch-maplibre-gestures.mjs');
      if (fs.existsSync(patchScript)) {
        try {
          execFileSync('node', [patchScript], { stdio: 'ignore' });
        } catch {
          // ignore patch failures if node_modules is missing or read-only
        }
      }

      const resValuesDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'values',
      );
      fs.mkdirSync(resValuesDir, { recursive: true });
      const dimensPath = path.join(resValuesDir, 'dimens.xml');

      const dimensContent = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <!-- MapLibre gesture tuning for low-DPI / high-DPI reliability:
         Increase scale span threshold so slight finger jitter during 2-finger rotation
         does not prematurely trigger scale/pinch zoom and disable rotation. -->
    <dimen name="mapbox_defaultScaleSpanSinceStartThreshold">20dp</dimen>
    <dimen name="maplibre_minimum_scale_speed">1.2dp</dimen>
    <dimen name="maplibre_minimum_angled_scale_speed">1.8dp</dimen>
    <dimen name="mapbox_internalMinSpan24">3mm</dimen>
    <dimen name="mapbox_internalMinSpan23">5mm</dimen>
</resources>
`;
      fs.writeFileSync(dimensPath, dimensContent, 'utf8');
      return modConfig;
    },
  ]);
};

module.exports = withMapLibreGestures;
