import type { UserProfile } from "@shared/app/types";
import { followButtonLabel } from "@shared/features/map/profile/profileLogic";

import { Button } from "../../ui/controls";

type FollowCopy = Parameters<typeof followButtonLabel>[0];

// The follow button of a profile header and of a person row; its label names
// the relation. In the header it is filled while you do not follow and
// outlined once you do. In a row (quiet) it is always the quiet outline, so a
// list of people is not a wall of primary buttons.
export function FollowButton({
  person,
  copy,
  quiet = false,
  onToggle,
}: {
  person: Pick<UserProfile, "isFollowing" | "followsYou">;
  copy: FollowCopy;
  quiet?: boolean;
  onToggle: () => void;
}) {
  const filled = !quiet && !person.isFollowing;
  return (
    <Button
      compact
      mode={filled ? "contained" : "outlined"}
      className={`pill-button${filled ? " filled" : ""}`}
      onClick={onToggle}
    >
      {followButtonLabel(copy, person)}
    </Button>
  );
}
