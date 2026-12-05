import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { openHistoryLayer } from "../lib/backHistory";
import { Button } from "./controls";

export type DialogAction = {
  label: string;
  onClick: () => void;
  danger?: boolean;
  loading?: boolean;
  disabled?: boolean;
};

// The one dialog of the web app (docs/UI_GUIDELINES.md "Dialogs and toasts"):
// a short title, a line or two, one primary and one quiet secondary action.
// `docked` is the non-blocking card (the first-visit choice): no scrim, it
// sits in a corner and leaves the page usable. `history` gives the dialog its
// own back step, for dialogs that no panel history covers.
export function Dialog({
  title,
  children,
  primary,
  secondary,
  tertiary,
  equalActions = false,
  onClose,
  docked = false,
  history = false,
  arriving = false,
  role = "dialog",
  className,
}: {
  title: string;
  children?: ReactNode;
  primary?: DialogAction;
  secondary?: DialogAction;
  /** A second quiet way out, as a text button before the secondary ("Zgłoś bez konta"). */
  tertiary?: DialogAction;
  equalActions?: boolean;
  onClose?: () => void;
  docked?: boolean;
  history?: boolean;
  arriving?: boolean;
  role?: "dialog" | "alertdialog";
  className?: string;
}) {
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const card = cardRef.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!docked) {
      // The dialog itself takes focus, so Enter runs no action (never a
      // deletion) and no button shows a focus ring on open.
      (card?.querySelector<HTMLElement>("[data-autofocus]") ?? card)?.focus();
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !closeRef.current || docked) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (!docked && previous && document.contains(previous)) previous.focus();
    };
  }, [docked]);

  useDialogBack(history, closeRef);

  const actions =
    primary || secondary || tertiary ? (
      <div className={`dialog-actions${equalActions ? " equal" : ""}`}>
        {tertiary ? <ActionButton action={tertiary} mode="text" secondary /> : null}
        {secondary ? <ActionButton action={secondary} mode={equalActions ? "outlined" : "text"} secondary /> : null}
        {primary ? <ActionButton action={primary} mode={equalActions ? "outlined" : "contained"} /> : null}
      </div>
    ) : null;

  const card = (
    <div
      ref={cardRef}
      className={`dialog${docked ? " docked" : ""}${arriving ? " arriving" : ""}${className ? ` ${className}` : ""}`}
      role={role}
      aria-modal={docked ? undefined : true}
      aria-labelledby={titleId}
      tabIndex={-1}
      onClick={(event) => event.stopPropagation()}
    >
      <h2 id={titleId} className="dialog-title">
        {title}
      </h2>
      {children ? <div className="dialog-body">{children}</div> : null}
      {actions}
    </div>
  );
  if (docked) return card;
  // On body, so a panel's transform or overflow never clips or moves it.
  return createPortal(
    <div className={`dialog-backdrop${arriving ? " arriving" : ""}`} onClick={() => closeRef.current?.()}>
      {card}
    </div>,
    document.body,
  );
}

function ActionButton({
  action,
  mode,
  secondary = false,
}: {
  action: DialogAction;
  mode: "contained" | "outlined" | "text";
  secondary?: boolean;
}) {
  return (
    <Button
      mode={mode}
      danger={action.danger}
      loading={action.loading}
      disabled={action.disabled}
      className={secondary ? "dialog-secondary" : "dialog-primary"}
      onClick={action.onClick}
    >
      {action.label}
    </Button>
  );
}

// One back step per open dialog, above the panel it opened over.
function useDialogBack(enabled: boolean, closeRef: React.RefObject<(() => void) | undefined>) {
  useEffect(() => {
    if (!enabled) return;
    return openHistoryLayer(() => closeRef.current?.());
  }, [closeRef, enabled]);
}
