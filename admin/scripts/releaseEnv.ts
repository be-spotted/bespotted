// A production build of the panel must not ship with a development Clerk key
// or point at another origin's API by accident.
export const checkAdminReleaseEnv = (env: Record<string, string | undefined>) => {
  if (!env.VITE_CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_")) {
    throw new Error("Production admin build requires a pk_live_ VITE_CLERK_PUBLISHABLE_KEY.");
  }
  const apiUrl = env.VITE_API_URL ?? "";
  if (apiUrl !== "" && !apiUrl.startsWith("https://")) {
    throw new Error("Production admin build requires VITE_API_URL to be empty (same origin) or HTTPS.");
  }
  const base = env.ADMIN_BASE_PATH ?? "/";
  if (!base.startsWith("/") || !base.endsWith("/")) {
    throw new Error("ADMIN_BASE_PATH must start and end with a slash.");
  }
};
