import type { IconName } from "../../../ui/controls/Icon";

// webapp/src/features/spots/actions/actionIcons.ts: one glyph per action
// wherever a post, a reply, a profile or a message offers it.
export const ACTION_ICONS = {
  report: "alert-circle-outline",
  edit: "pencil-outline",
  delete: "trash-can-outline",
  showOnMap: "map-marker-outline",
} as const satisfies Record<string, IconName>;
