import type { ReactNode } from "react";

// A person as a panel's title (the open post's author, the other side of a
// chat): a 40px picture, the name and, under it, the @handle. With onOpen it
// opens their profile.
export function HeaderPerson({
  picture,
  name,
  handle,
  open,
}: {
  picture: ReactNode;
  name: string;
  handle?: string | null;
  open?: { label: string; onOpen: () => void };
}) {
  const body = (
    <>
      {picture}
      <span className="header-person-text">
        <span className="header-person-name one-line">{name}</span>
        {handle ? <span className="header-person-handle one-line">{handle}</span> : null}
      </span>
    </>
  );
  if (!open) return <div className="header-person">{body}</div>;
  return (
    <button type="button" className="header-person" aria-label={`${open.label}: ${name}`} onClick={open.onOpen}>
      {body}
    </button>
  );
}
