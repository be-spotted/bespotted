import type { ReactNode } from "react";

import { ProfileAvatar } from "../../ui/Avatar";
import { ListRow } from "../../ui/ListRow";

// A person in a list: 40px avatar, name, @handle, an optional bio line and
// one action (the follow button).
export function PersonRow({
  person,
  openLabel,
  onOpen,
  action,
}: {
  person: { displayName: string; handle?: string | null; avatarUri?: string | null; bio?: string | null };
  openLabel: string;
  onOpen: () => void;
  action?: ReactNode;
}) {
  const handle = person.handle?.replace(/^@/, "");
  return (
    <ListRow
      leading={<ProfileAvatar avatarUri={person.avatarUri} name={person.displayName} size={40} />}
      title={person.displayName}
      subtitle={handle ? `@${handle}` : undefined}
      detail={person.bio ?? undefined}
      openLabel={`${openLabel}: ${person.displayName}`}
      onOpen={onOpen}
      action={action}
    />
  );
}
