import { useEffect, useId, useRef, type ReactNode } from "react";

import { COPY } from "../copy";

type Props = {
  title: string;
  open: boolean;
  side?: boolean;
  // Escape and the close button call this; a pending save can refuse it.
  onClose: () => void;
  children: ReactNode;
};

// The native dialog gives focus trapping, Escape and the backdrop for free.
export function Dialog({ title, open, side, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={side ? "dialog dialog-side" : "dialog"}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {open ? (
        <>
          <div className="dialog-head">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="icon-button" aria-label={COPY.close} title={COPY.close} onClick={onClose}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className="dialog-body">{children}</div>
        </>
      ) : null}
    </dialog>
  );
}
