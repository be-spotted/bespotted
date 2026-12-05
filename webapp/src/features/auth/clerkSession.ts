type SessionLike = {
  id: string;
  status: string;
  remove?: () => Promise<unknown>;
};
type ClientLike = {
  lastActiveSessionId: string | null;
  sessions: SessionLike[];
  reload?: () => Promise<unknown>;
};
export type ClerkLike = {
  client: ClientLike | undefined | null;
  session?: { getToken: () => Promise<string | null> } | null;
  setActive: (params: { session: string }) => Promise<unknown>;
};

// clerk-js picks the browser's session only from the first client it sees.
// When its first client request takes over 7 s it starts from an empty
// client, and the session that arrives later is never made active: the app
// looks signed out and every new Google sign-in fails with session_exists.
export function adoptableSessionId(client: ClientLike | undefined | null): string | null {
  const active = client?.sessions.filter((session) => session.status === "active") ?? [];
  return (active.find((session) => session.id === client?.lastActiveSessionId) ?? active[0])?.id ?? null;
}

const inFlight = new Map<string, Promise<boolean>>();

/** Makes the browser's existing session the app's, if it can mint a token. */
export function activateSession(clerk: ClerkLike, sessionId: string): Promise<boolean> {
  const running = inFlight.get(sessionId);
  if (running) return running;
  const work = (async () => {
    try {
      await clerk.setActive({ session: sessionId });
      return Boolean(await clerk.session?.getToken());
    } catch (error) {
      console.warn("Could not use the existing Clerk session", error);
      return false;
    } finally {
      inFlight.delete(sessionId);
    }
  })();
  inFlight.set(sessionId, work);
  return work;
}

/** True once a session the browser already holds is the app's. */
export async function adoptExistingSession(clerk: ClerkLike, { refresh }: { refresh: boolean }) {
  if (refresh) await clerk.client?.reload?.().catch(() => undefined);
  const id = adoptableSessionId(clerk.client);
  return id ? activateSession(clerk, id) : false;
}

const LIVE = new Set(["active", "pending"]);

// Signing out through Clerk reloads the page to afterSignOutUrl, so the
// sessions that block a new sign-in are removed one by one instead.
export async function removeBlockingSessions(clerk: ClerkLike) {
  const sessions = clerk.client?.sessions.filter((session) => LIVE.has(session.status)) ?? [];
  await Promise.all(sessions.map((session) => session.remove?.().catch(() => undefined)));
}
