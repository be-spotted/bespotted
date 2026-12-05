import { useEffect, useRef } from "react";

import { COPY } from "../copy";
import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";

type Props = {
  title: string;
  body: string;
  details: string[];
  confirmLabel: string;
  danger?: boolean;
  pending: boolean;
  onBack: () => void;
  onConfirm: () => void;
};

export function ConfirmStep({ title, body, details, confirmLabel, danger, pending, onBack, onConfirm }: Props) {
  const back = useRef<HTMLButtonElement>(null);
  // Focus lands on "back", so a stray Enter never confirms.
  useEffect(() => back.current?.focus(), []);
  const lines = details.filter((line) => line.trim() !== "");
  return (
    <div
      className={danger ? "confirm" : "confirm confirm-safe"}
      role="alertdialog"
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || pending) return;
        event.stopPropagation();
        onBack();
      }}
    >
      <p className="confirm-title">{title}</p>
      <p>{body}</p>
      {lines.length > 0 ? (
        <ul>
          {lines.map((line) => <li key={line} className="pre">{line}</li>)}
        </ul>
      ) : null}
      <ActionRow>
        <Button ref={back} disabled={pending} onClick={onBack}>{COPY.back}</Button>
        <Button variant={danger ? "dangerSolid" : "primary"} busy={pending} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </ActionRow>
    </div>
  );
}
