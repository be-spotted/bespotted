import { mdiBookmark, mdiBookmarkOutline } from "@mdi/js";

import { PostActionButton } from "./PostActionButton";

export function SaveButton({
  saved,
  labels,
  onToggle,
}: {
  saved: boolean;
  labels: { save: string; saved: string };
  onToggle: () => void;
}) {
  return (
    <PostActionButton
      icon={saved ? mdiBookmark : mdiBookmarkOutline}
      label={saved ? labels.saved : labels.save}
      active={saved}
      pressed={saved}
      onClick={onToggle}
    />
  );
}
