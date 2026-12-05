import { mdiHeart, mdiHeartOutline } from "@mdi/js";
import { useLayoutEffect, useRef } from "react";

import type { AppLanguage } from "@shared/app/types";
import { thanksCountLabel } from "@shared/i18n/thanksCountCopy";
import { MdiIcon } from "../../../ui/MdiIcon";
import { ICON_SIZE, PostActionButton, type PostActionSize } from "./PostActionButton";
import { playThanks } from "./playThanks";

const MAX_SHOWN_COUNT = 999;

// The thanks heart of a post and of a reply. Only the author sees a count:
// their own post or reply has no heart button; its place shows a quiet
// outline heart, not a control, with the number once someone thanked, so the
// row never has an empty hole where the heart sits for everyone else. On your
// own content the place has one fixed width, with room for the count up to
// "999+", so a new thanks never moves the icons after it.
// Everyone else's heart is the plain button. A guest's tap reaches onToggle,
// whose toggle asks them to sign in. A thanks that turns on while the heart
// is on screen is answered (playThanks.ts), however it was given: the button
// or a double tap on the post.
export function LikeButton({
  liked,
  own,
  label,
  size = "regular",
  count = 0,
  language,
  onToggle,
}: {
  liked: boolean;
  own: boolean;
  label: string;
  size?: PostActionSize;
  count?: number;
  language: AppLanguage;
  onToggle: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const wasLiked = useRef(liked);
  useLayoutEffect(() => {
    const icon = liked && !wasLiked.current ? button.current?.querySelector<HTMLElement>(".post-action-icon") : null;
    wasLiked.current = liked;
    if (icon) playThanks(icon);
  }, [liked]);
  const place = `like-place size-${size}`;
  if (own) {
    return (
      <span className={place}>
        <span
          className={`post-action own-thanks tone-like size-${size}`}
          role="img"
          aria-label={thanksCountLabel(count, language)}
        >
          <span className="post-action-icon">
            <MdiIcon path={mdiHeartOutline} size={ICON_SIZE[size]} />
          </span>
          {count > 0 ? (
            <span className="post-action-count" aria-hidden="true">
              {count > MAX_SHOWN_COUNT ? `${MAX_SHOWN_COUNT}+` : count}
            </span>
          ) : null}
        </span>
      </span>
    );
  }
  return (
    <PostActionButton
      icon={liked ? mdiHeart : mdiHeartOutline}
      label={label}
      tone="like"
      active={liked}
      pressed={liked}
      size={size}
      buttonRef={button}
      onClick={onToggle}
    />
  );
}
