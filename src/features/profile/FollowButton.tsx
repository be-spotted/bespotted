import React from "react";
import type { StyleProp, ViewStyle } from "react-native";

import type { UserProfile } from "../../app/types";
import { Button } from "../../ui/controls/Button";
import { followButtonLabel } from "../map/profile/profileLogic";

type FollowCopy = Parameters<typeof followButtonLabel>[0];

// webapp FollowButton: the label names the relation. In the header it is
// filled while you do not follow and outlined once you do; in a person row
// (quiet) it is always the outline, so a list is not a wall of primaries.
export function FollowButton({
  person,
  copy,
  quiet = false,
  onToggle,
  style,
}: {
  person: Pick<UserProfile, "isFollowing" | "followsYou">;
  copy: FollowCopy;
  quiet?: boolean;
  onToggle: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const filled = !quiet && !person.isFollowing;
  return <Button size="pill" mode={filled ? "contained" : "outlined"} label={followButtonLabel(copy, person)} onPress={onToggle} style={style} />;
}
