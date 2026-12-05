const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const SOURCES = 'android/src/main/java/com/reactnativekeyboardcontroller';

const VISIBLE = 'val systemBarInsets = insets.getInsets(WindowInsetsCompat.Type.systemBars())';
const STABLE = 'val systemBarInsets = insets.getInsetsIgnoringVisibility(WindowInsetsCompat.Type.systemBars())';

// The library keeps the app under the status bar with a margin of the bar's
// visible height, so another window that hides the bar (MIUI's share chooser)
// moves the whole app up behind itself. The margin has to be the bar's height
// whether it shows or not.
function keepStatusBarMargin(contents) {
  if (contents.includes(STABLE)) return contents;
  if (!contents.includes(VISIBLE)) throw new Error('withKeyboardControllerInsets: status bar margin not found');
  return contents.replace(VISIBLE, STABLE);
}

const ANY_CHANGE = 'if (mReactContext.windowSoftInputMode != mode) {';
const ADJUST_CHANGE =
  'if ((mReactContext.windowSoftInputMode xor mode) and android.view.WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST != 0) {';

// Every screen with a text field sets adjustResize when it opens and the
// window's first mode back when it closes. Those two differ only in a bit
// Android adds by itself (forward navigation), but each set is a window
// relayout: 7 to 13 ms on the UI thread in the first frame of the screen.
function skipEqualInputMode(contents) {
  if (contents.includes(ADJUST_CHANGE)) return contents;
  if (!contents.includes(ANY_CHANGE)) throw new Error('withKeyboardControllerInsets: input mode check not found');
  return contents.replace(ANY_CHANGE, ADJUST_CHANGE);
}

const PATCHES = {
  'views/EdgeToEdgeReactViewGroup.kt': keepStatusBarMargin,
  'modules/KeyboardControllerModuleImpl.kt': skipEqualInputMode,
};

const withKeyboardControllerInsets = (config) =>
  withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const library = path.dirname(
        require.resolve('react-native-keyboard-controller/package.json', { paths: [modConfig.modRequest.projectRoot] }),
      );
      for (const [name, patch] of Object.entries(PATCHES)) {
        const file = path.join(library, SOURCES, name);
        const contents = fs.readFileSync(file, 'utf8');
        const next = patch(contents);
        if (next !== contents) fs.writeFileSync(file, next);
      }
      return modConfig;
    },
  ]);

module.exports = withKeyboardControllerInsets;
module.exports.keepStatusBarMargin = keepStatusBarMargin;
module.exports.skipEqualInputMode = skipEqualInputMode;
