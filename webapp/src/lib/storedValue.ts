// The web AsyncStorage shim sits on localStorage, so a value it wrote can be
// read before the first paint instead of one frame after it.
export function readStoredValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
