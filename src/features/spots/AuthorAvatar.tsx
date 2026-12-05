import React from "react";
import { Pressable } from "react-native";

import { hitSlopFor } from "../../ui/controls/buttonLook";
import { Avatar, IconAvatar } from "../../ui/lists/Avatar";
import { nativeTargetMin } from "../../ui/tokens/webTokens";

export type PostAuthor =
  | { anonymous: true; label: string }
  | { anonymous?: false; name: string; avatarUri?: string | null };

// webapp/src/features/spots/AuthorAvatar.tsx: the author's picture on a post,
// a card or a reply. An anonymous post shows the incognito mark in a ringed
// circle of the same size, never a picture. With open the picture is a
// button to the profile; without it, it sits inside a control that already
// opens something.
export function AuthorAvatar({ author, size, open }: { author: PostAuthor; size: number; open?: { label: string; onOpen: () => void } }) {
  if (author.anonymous) return <IconAvatar icon="incognito" size={size} label={author.label} />;
  const picture = <Avatar uri={author.avatarUri} name={author.name} size={size} />;
  if (!open) return picture;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${open.label}: ${author.name}`}
      onPress={open.onOpen}
      hitSlop={hitSlopFor(size, size, nativeTargetMin)}
      style={({ pressed }) => ({ borderRadius: size / 2, opacity: pressed ? 0.8 : 1 })}
    >
      {picture}
    </Pressable>
  );
}
