import React from "react";

import { Avatar } from "../../ui/lists/Avatar";
import { ListRow } from "../../ui/lists/ListRow";

const PICTURE = 40;

// webapp PersonRow: a 40px avatar, the name, @handle, an optional bio line
// and one action (the follow button).
export function PersonRow({
  person,
  openLabel,
  onOpen,
  action,
}: {
  person: { displayName: string; handle?: string | null; avatarUri?: string | null; bio?: string | null };
  openLabel: string;
  onOpen: () => void;
  action?: React.ReactNode;
}) {
  const handle = person.handle?.replace(/^@/, "");
  return (
    <ListRow
      leading={<Avatar uri={person.avatarUri} name={person.displayName} size={PICTURE} />}
      title={person.displayName}
      subtitle={handle ? `@${handle}` : undefined}
      detail={person.bio ?? undefined}
      openLabel={`${openLabel}: ${person.displayName}`}
      onOpen={onOpen}
      action={action}
    />
  );
}
