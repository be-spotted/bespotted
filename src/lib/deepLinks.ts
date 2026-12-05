const WEB_APP_ORIGIN = "https://app.be-spotted.org";

export const spotWebLinkFor = (spotId: string) =>
  `${WEB_APP_ORIGIN}/spots/${encodeURIComponent(spotId)}`;

// `bespotted://spots/<id>` parses with hostname "spots"; for
// `https://app.be-spotted.org/spots/<id>` the hostname is the web host, so a
// dotted hostname is never part of the route.
export const spotIdFromDeepLinkParts = (
  hostname: string | null | undefined,
  path: string | null | undefined,
) => {
  const routeHost = hostname && !hostname.includes(".") ? hostname : null;
  const parts = [routeHost, path]
    .filter((part): part is string => !!part)
    .flatMap((part) => part.split("/"))
    .filter(Boolean);
  // Only /spots/<id>, as the web router: a longer path is another page.
  if (parts.length !== 2 || parts[0] !== "spots") return null;

  try {
    return decodeURIComponent(parts[1]);
  } catch {
    return null;
  }
};
