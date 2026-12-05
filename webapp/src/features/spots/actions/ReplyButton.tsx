import { mdiCommentOutline } from "@mdi/js";

import { PostActionButton, type PostActionSize } from "./PostActionButton";

// Replying: on a post it opens the replies and shows their count, on a reply
// it starts an answer to it.
export function ReplyButton({
  label,
  count,
  size,
  onClick,
}: {
  label: string;
  count?: number;
  size?: PostActionSize;
  onClick: () => void;
}) {
  return <PostActionButton icon={mdiCommentOutline} label={label} count={count} size={size} onClick={onClick} />;
}
