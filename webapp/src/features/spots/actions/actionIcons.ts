import {
  mdiAlertCircleOutline,
  mdiMapMarkerOutline,
  mdiPencilOutline,
  mdiTrashCanOutline,
} from "@mdi/js";

// One glyph per action wherever a post, a reply, a profile or a message offers it.
export const ACTION_ICONS = {
  report: mdiAlertCircleOutline,
  edit: mdiPencilOutline,
  delete: mdiTrashCanOutline,
  showOnMap: mdiMapMarkerOutline,
} as const;
