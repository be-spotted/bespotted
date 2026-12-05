// Signs a measurement browser in as a real account through a one-time Clerk
// sign-in ticket, and revokes exactly that session afterwards.
import { readFileSync } from "node:fs";

const CLERK_API = "https://api.clerk.com/v1";

function secretKey() {
  const file = process.env.PERF_CLERK_SECRET_FILE;
  if (!file) throw new Error("Signed-in runs need PERF_CLERK_SECRET_FILE and PERF_USER_ID.");
  return readFileSync(file, "utf8").trim();
}

async function clerkBackend(path, body) {
  const response = await fetch(`${CLERK_API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${secretKey()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  if (!response.ok) throw new Error(`Clerk ${path} answered ${response.status}`);
  return response.json();
}

export async function signInPage(session) {
  const userId = process.env.PERF_USER_ID;
  if (!userId) throw new Error("Signed-in runs need PERF_USER_ID.");
  const { token } = await clerkBackend("/sign_in_tokens", { user_id: userId, expires_in_seconds: 120 });
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (await session.evaluate("Boolean(window.Clerk && window.Clerk.loaded)")) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return session.evaluate(`(async () => {
    const attempt = await window.Clerk.client.signIn.create({ strategy: "ticket", ticket: ${JSON.stringify(token)} });
    await window.Clerk.setActive({ session: attempt.createdSessionId });
    return attempt.createdSessionId;
  })()`);
}

export async function revokeSession(sessionId) {
  if (sessionId) await clerkBackend(`/sessions/${sessionId}/revoke`);
}
