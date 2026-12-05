import { useUser } from "@clerk/clerk-react";
import { useEffect, useId, useRef, useState } from "react";

import { COPY } from "../copy";
import { Button } from "../ui/Button";

type Props = { userId: string; onSignOut: () => void };

export function AccountMenu({ userId, onSignOut }: Props) {
  const { user } = useUser();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const name = user?.fullName || user?.primaryEmailAddress?.emailAddress || COPY.operator;
  const email = user?.primaryEmailAddress?.emailAddress ?? null;
  const initial = name.trim().charAt(0).toUpperCase() || "?";

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="account" ref={root}>
      <button
        ref={button}
        type="button"
        className="account-button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`${COPY.accountMenu}: ${name}`}
        onClick={() => setOpen(!open)}
      >
        <span className="avatar" aria-hidden="true">{initial}</span>
        <span className="account-label small">{name}</span>
      </button>
      {open ? (
        <div className="account-menu" id={menuId}>
          <dl>
            <dt>{COPY.signedInAs}</dt>
            <dd>{name}{email && email !== name ? <><br /><span className="muted small">{email}</span></> : null}</dd>
            <dt>{COPY.accountId}</dt>
            <dd><code>{userId}</code></dd>
          </dl>
          <Button onClick={onSignOut}>{COPY.signOut}</Button>
        </div>
      ) : null}
    </div>
  );
}
