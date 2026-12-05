import React from "react";

import { PostActionButton, type PostActionSize } from "./PostActionButton";

// Replying: on a post it goes to the replies and shows their count, on a
// reply it starts an answer to it.
export function ReplyButton({
  label,
  count,
  size,
  onPress,
}: {
  label: string;
  count?: number;
  size?: PostActionSize;
  onPress: () => void;
}) {
  return <PostActionButton icon="comment-outline" label={label} count={count} size={size} onPress={onPress} />;
}
