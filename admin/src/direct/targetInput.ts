import { spotIdFromDeepLinkParts } from "@shared/lib/deepLinks";

export type TargetType = "spot" | "reply";
export type ParsedTarget = { targetType: TargetType; targetId: string; fromLink: boolean };

const MAX_ID_CHARS = 128;
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;

// A post link (web or app scheme) always names a spot. A bare id is taken as
// the type the operator picked, because spot and reply ids look the same.
export function parseTargetInput(raw: string, typeForBareId: TargetType): ParsedTarget | null {
  const value = raw.trim();
  if (!value) return null;
  if (value.includes("/")) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return null;
    }
    const spotId = spotIdFromDeepLinkParts(url.hostname, url.pathname)?.trim();
    return spotId && spotId.length <= MAX_ID_CHARS && ID_PATTERN.test(spotId)
      ? { targetType: "spot", targetId: spotId, fromLink: true }
      : null;
  }
  if (value.length > MAX_ID_CHARS || !ID_PATTERN.test(value)) return null;
  return { targetType: typeForBareId, targetId: value, fromLink: false };
}
