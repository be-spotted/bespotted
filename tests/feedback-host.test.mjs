import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

const { toastShowMs } = await import("../src/ui/overlays/toastQueue.ts");

const root = new URL("../", import.meta.url);
const source = (path) => readFileSync(new URL(path, root), "utf8");
const filesUnder = (dir) =>
  readdirSync(new URL(dir, root)).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(new URL(path, root)).isDirectory()) return filesUnder(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });

test("the app has one toast queue and one dialog family", () => {
  for (const gone of ["SnackbarHost.tsx", "ComposerToast.tsx", "snackTiming.ts"]) {
    assert.equal(existsSync(new URL(`src/features/map/view/${gone}`, root)), false, gone);
  }
  for (const path of filesUnder("src")) {
    const code = source(path);
    assert.doesNotMatch(code, /import \{[^}]*\bAlert\b[^}]*\} from "react-native"/, path);
    assert.doesNotMatch(code, /<SnackbarHost|\bsnack: string|ctx\.snack\b/, path);
  }
  const screen = source("src/features/map/MapScreen.tsx");
  assert.match(screen, /const setSnack = useCallback\(\(message: string\) => \{\s+if \(message && !FEED_LOAD_FAILED\.has\(message\)\) showToast\(message\);/);
  assert.doesNotMatch(source("src/features/map/screen/useMapScreenState.ts"), /\bsnack\b/);
});

test("a toast stays 4 seconds, a long one 8, one with a helpline number until it is tapped", () => {
  assert.equal(toastShowMs("Zapisano"), 4_000);
  assert.equal(toastShowMs("Nie udało się wysłać zdjęcia. Sprawdź połączenie i spróbuj ponownie."), 8_000);
  assert.equal(toastShowMs("Ten wpis czeka na moderatora. Zadzwoń pod bezpłatny numer 800 70 2222."), null);
  assert.match(source("src/ui/overlays/ToastHost.tsx"), /if \(!current \|\| held \|\| showMs === null\) return;/);
});
