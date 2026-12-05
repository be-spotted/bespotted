import React from "react";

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
      icon={saved ? "bookmark" : "bookmark-outline"}
      label={saved ? labels.saved : labels.save}
      active={saved}
      onPress={onToggle}
    />
  );
}
