// Clerk keeps `__client_uat` (and a copy suffixed per instance) on the parent
// domain: "0" once it has seen the browser signed out, the sign-in time while
// a session lives. A first visit has none yet.
// A live session also leaves `__session` on this host.
const CLIENT_UAT = /(?:^|;\s*)(__client_uat(?:_[A-Za-z0-9-]+)?)=([^;]*)/g;
const SESSION = /(?:^|;\s*)__session(?:_[A-Za-z0-9-]+)?=/;

// True only when every Clerk marker says signed out and no session token is
// there. A missing or unreadable cookie gives no hint, and the shell waits
// for Clerk as before; a member never gets the guest shell or its cached feed.
export function signedOutHint(cookie: string): boolean {
  const values = [...cookie.matchAll(CLIENT_UAT)].map((match) => match[2]);
  return values.length > 0 && values.every((value) => value === "0") && !SESSION.test(cookie);
}

export { authShape, type AuthShape } from "@shared/features/auth/authShape";
