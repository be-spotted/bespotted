const { withAndroidStyles, withMainActivity } = require('expo/config-plugins');

const MARKER = '// @generated bespotted system bars appearance';
const THEME = 'AppTheme';
const BAR_ITEMS = ['android:windowLightStatusBar', 'android:windowLightNavigationBar'];

// The status and navigation bar icons follow the app's theme: the app sets the
// night mode to its theme (Appearance.setColorScheme), which reaches the
// activity as a uiMode change it handles itself.
// - The mode is read from the resources, never from newConfig: a change the
//   system sends (rotation, font size) carries the system's night mode, and
//   AppCompat puts the app's own one back into the resources.
// - From Android 12 it is written to the window's controller too. Core writes
//   only the old view flags there, and a window ignores those once anything
//   used the controller on it (the splash screen's exit does). Both bars are
//   written, so the old flags and the controller can never disagree.
const KOTLIN_METHODS = `
  ${MARKER}
  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    applySystemBarsAppearance()
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus) applySystemBarsAppearance()
  }

  private fun applySystemBarsAppearance() {
    val night = (resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) ==
      android.content.res.Configuration.UI_MODE_NIGHT_YES
    val bars = androidx.core.view.WindowCompat.getInsetsController(window, window.decorView)
    bars.isAppearanceLightStatusBars = !night
    bars.isAppearanceLightNavigationBars = !night
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val light = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
        android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
      window.insetsController?.setSystemBarsAppearance(if (night) 0 else light, light)
    }
  }
`;

function addSystemBarsAppearance(contents) {
  if (contents.includes(MARKER)) return contents;
  const onCreate = 'super.onCreate(null)';
  if (!contents.includes(onCreate)) throw new Error('withAndroidActivity: MainActivity.onCreate not found');
  if (!contents.includes('import android.os.Build')) throw new Error('withAndroidActivity: MainActivity does not import Build');
  const withCall = contents.replace(onCreate, `${onCreate}\n    applySystemBarsAppearance()`);
  const end = withCall.lastIndexOf('}');
  return `${withCall.slice(0, end).trimEnd()}\n${KOTLIN_METHODS}}\n`;
}

// The splash screen's exit sets both bars from the theme's attributes, at a
// time of its own, so the theme has to say the same as the night mode.
function addBarItems(styles) {
  const theme = styles.resources.style?.find((style) => style.$.name === THEME);
  if (!theme) throw new Error(`withAndroidActivity: style ${THEME} not found`);
  theme.item = [
    ...(theme.item ?? []).filter((item) => !BAR_ITEMS.includes(item.$.name)),
    ...BAR_ITEMS.map((name) => ({ $: { name }, _: '?attr/isLightTheme' })),
  ];
  return styles;
}

const withAndroidActivity = (config) => {
  config = withAndroidStyles(config, (modConfig) => {
    modConfig.modResults = addBarItems(modConfig.modResults);
    return modConfig;
  });
  return withMainActivity(config, (modConfig) => {
    if (modConfig.modResults.language !== 'kt') throw new Error('withAndroidActivity: MainActivity must be Kotlin');
    modConfig.modResults.contents = addSystemBarsAppearance(modConfig.modResults.contents);
    return modConfig;
  });
};

module.exports = withAndroidActivity;
module.exports.addBarItems = addBarItems;
module.exports.addSystemBarsAppearance = addSystemBarsAppearance;
