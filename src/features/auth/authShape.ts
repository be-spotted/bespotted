export type AuthShape = "wait" | "guest" | "member";

// What to paint, on the web and in the app: Clerk's answer decides once it is
// in. Before that, a signed-out hint paints the guest shell at once and the
// app's member hint that member's map; anything else keeps the boot splash, so
// a member never sees the guest shell from a missing hint.
export function authShape({
  isLoaded,
  isSignedIn,
  timedOut,
  hintSignedOut,
  hintMember = false,
}: {
  isLoaded: boolean;
  isSignedIn: boolean | undefined;
  timedOut: boolean;
  hintSignedOut: boolean;
  hintMember?: boolean;
}): AuthShape {
  if (isLoaded) return isSignedIn ? "member" : "guest";
  // The member's map stays past the load timeout: its requests wait for Clerk.
  if (hintMember) return "member";
  if (timedOut || hintSignedOut) return "guest";
  return "wait";
}
