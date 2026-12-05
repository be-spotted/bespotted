import { withoutSignInMarker } from "./browserEscape";
import { SIGN_IN_PATH } from "./ssoCallback";

/**
 * True when this page load asks for the sign-in prompt: the escape marker or
 * the sign-in path. The marker leaves the address at once, so a reload or a
 * copied link does not reopen the prompt.
 */
export function takeSignInArrival({ location, history }: Pick<Window, "location" | "history">) {
  const markerless = withoutSignInMarker(location.href);
  if (markerless) {
    try {
      history.replaceState(history.state, "", markerless);
    } catch {
      // An unusual address (for example a path starting with //) keeps its marker.
    }
  }
  return markerless !== null || location.pathname === SIGN_IN_PATH;
}
