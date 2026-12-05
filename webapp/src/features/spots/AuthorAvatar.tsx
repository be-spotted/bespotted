import { mdiIncognito } from "@mdi/js";

import { ProfileAvatar } from "../../ui/Avatar";
import { IconAvatar } from "../../ui/IconAvatar";

type Author =
  | { anonymous: true; label: string }
  | { anonymous?: false; name: string; avatarUri?: string | null };

// The author's picture on a post, a card or a reply. An anonymous post shows
// the incognito mark in a ringed circle of the same size, never a picture.
// With onOpen the picture is a button to the profile; without it, it is
// inside a control that already opens something.
export function AuthorAvatar({
  author,
  size,
  open,
}: {
  author: Author;
  size: number;
  open?: { label: string; onOpen: () => void };
}) {
  const style = { width: size, height: size };
  if (author.anonymous) return <IconAvatar icon={mdiIncognito} size={size} label={author.label} />;
  const picture = <ProfileAvatar avatarUri={author.avatarUri} name={author.name} size={size} />;
  if (!open) return <span className="author-avatar" style={style}>{picture}</span>;
  return (
    <button
      type="button"
      className="author-avatar"
      style={style}
      aria-label={`${open.label}: ${author.name}`}
      onClick={open.onOpen}
    >
      {picture}
    </button>
  );
}
