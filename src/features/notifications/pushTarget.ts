import { operatorTabFromPushData } from "../moderation/operatorInboxRequest";
import type { ModerationInboxTab } from "../moderation/types";
import { isNotificationsPushData, spotIdFromPushData } from "./pushPreferences";

export type PushTarget =
  | { kind: "spot"; spotId: string }
  | { kind: "operator"; tab: ModerationInboxTab }
  | { kind: "notifications" };

// What a tapped push opens. The backend sends a post (new post, reply,
// mention, event reminder), a notice (/notifications) or an operator alert
// (/admin/...); anything else opens nothing.
export function pushTargetFromData(data: unknown): PushTarget | null {
  const spotId = spotIdFromPushData(data);
  if (spotId) return { kind: "spot", spotId };
  const tab = operatorTabFromPushData(data);
  if (tab) return { kind: "operator", tab };
  return isNotificationsPushData(data) ? { kind: "notifications" } : null;
}
