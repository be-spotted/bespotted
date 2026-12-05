// Checks the env of a production web build so a release cannot ship with a
// development Clerk key or a local API, in the spirit of app.config.ts.
const privateHost = (rawHostname: string) => {
  const hostname = rawHostname.replace(/\.$/, "");
  return (
    (!hostname.startsWith("[") && !hostname.includes(".")) ||
    hostname === "0.0.0.0" ||
    /\.(localhost|local|internal)$/.test(hostname) ||
    /^127\./.test(hostname) ||
    /^10\./.test(hostname) ||
    /^169\.254\./.test(hostname) ||
    /^192\.168\./.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(hostname) ||
    /^\[(::1?|f[cd]|fe[89ab])/i.test(hostname)
  );
};

const requirePublicHttps = (label: string, value: string | undefined) => {
  if (!value) throw new Error(`Production web build requires ${label}.`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`Production web build requires a valid ${label}.`);
  }
  if (url.protocol !== "https:" || url.username || url.password || privateHost(url.hostname)) {
    throw new Error(`Production web build requires a public HTTPS ${label}.`);
  }
};

export const checkReleaseEnv = (env: Record<string, string | undefined>) => {
  if (!env.VITE_CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_")) {
    throw new Error("Production web build requires a pk_live_ VITE_CLERK_PUBLISHABLE_KEY.");
  }
  requirePublicHttps("VITE_API_URL", env.VITE_API_URL);
  // Analytics is opt-in, but a release without the key would never ask.
  if (!env.VITE_POSTHOG_API_KEY?.startsWith("phc_")) {
    throw new Error("Production web build requires a phc_ VITE_POSTHOG_API_KEY.");
  }
  if (env.VITE_POSTHOG_HOST !== undefined) requirePublicHttps("VITE_POSTHOG_HOST", env.VITE_POSTHOG_HOST);
  // config.ts keeps empty strings (it uses ??), so a defined but empty value
  // would ship broken place search or style fallbacks.
  if (env.VITE_TILE_BASE_URL !== undefined) requirePublicHttps("VITE_TILE_BASE_URL", env.VITE_TILE_BASE_URL);
  if (env.VITE_PLACE_SEARCH_URL !== undefined) requirePublicHttps("VITE_PLACE_SEARCH_URL", env.VITE_PLACE_SEARCH_URL);
};
