import { useId, useState, type ReactNode } from "react";

import { hideGroundReady, type HideGround } from "@shared/features/moderation/moderationRules";

import { COPY } from "../copy";
import { AccountForm } from "../decision/AccountForm";
import { ConfirmStep } from "../decision/ConfirmStep";
import { HideGroundFields, groundSummary, type HideGroundDraft } from "../decision/HideGroundFields";
import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";
import { Checkbox, TextField } from "../ui/Field";
import { Notice } from "../ui/States";
import type { DirectActions, DirectTarget } from "./useDirectActions";

const NOTE_MAX = 500;
const NOTE_MIN = 2;

type Mode = "hide" | "restore" | "ban";

type Props = {
  actions: DirectActions;
  canBanAccounts: boolean;
  // null when the panel could not tell whether the target is hidden.
  hidden: boolean | null;
  target: DirectTarget;
  // Shown before the actions while no form is open, such as a link to the post.
  extra?: ReactNode;
};

// Hide, restore and ban for one post or reply, with the inbox's rule picker,
// note, author notice and confirmation step.
export function TargetActions({ actions, canBanAccounts, hidden, target, extra }: Props) {
  const id = useId();
  const [mode, setMode] = useState<Mode | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState("");
  const [ground, setGround] = useState<HideGroundDraft>({});
  const [notifyAuthor, setNotifyAuthor] = useState(true);
  const pending = actions.pending;
  const result = actions.resultFor(target);

  const close = () => {
    setMode(null);
    setConfirming(false);
    setNote("");
    setGround({});
    setNotifyAuthor(true);
  };
  const finish = async (work: Promise<boolean>) => {
    if (await work) close();
    else setConfirming(false);
  };

  // Success shows on the page, since the reload after it can replace this card.
  const status = result && !result.ok ? <Notice tone="error">{result.text}</Notice> : null;

  if (mode === "ban") {
    return (
      <div className="form">
        {status}
        <AccountForm
          mode="ban"
          pending={pending}
          shadowed={false}
          onCancel={close}
          onSubmit={(input) => void finish(actions.banAuthor(target, input))}
        />
      </div>
    );
  }
  if (mode && confirming) {
    const hide = mode === "hide";
    return (
      <div className="form">
        {status}
        <ConfirmStep
          title={hide ? COPY.hideConfirmTitle : COPY.restoreConfirmTitle}
          body={hide ? COPY.hideConfirmBody : COPY.restoreConfirmBody}
          details={[...(hide ? groundSummary(ground) : []), note.trim(), ...(hide ? [notifyAuthor ? COPY.notifyYes : COPY.notifyNo] : [])]}
          confirmLabel={hide ? COPY.actionsHideNow : COPY.actionsRestoreNow}
          danger={hide}
          pending={pending}
          onBack={() => setConfirming(false)}
          onConfirm={() =>
            void finish(
              hide
                ? actions.hide(target, { note, ground: ground as HideGround, notifyAuthor })
                : actions.restore(target, note),
            )
          }
        />
      </div>
    );
  }
  if (mode) {
    const hide = mode === "hide";
    const ready = note.trim().length >= NOTE_MIN && (!hide || hideGroundReady(ground));
    return (
      <div className="form">
        {status}
        <TextField
          label={COPY.operatorNote}
          value={note}
          counter={{ max: NOTE_MAX }}
          placeholder={COPY.notePlaceholder}
          hint={COPY.actionsNoteRequired}
          onChange={(text) => setNote(text.replace(/[\r\n]/g, " ").slice(0, NOTE_MAX))}
        />
        {hide ? (
          <>
            <HideGroundFields disabled={pending} id={id} value={ground} onChange={setGround} />
            <div className="stack">
              <Checkbox label={COPY.notifyAuthor} checked={notifyAuthor} disabled={pending} onChange={setNotifyAuthor} />
              {!notifyAuthor ? <span className="muted small">{COPY.notifyAuthorHint}</span> : null}
            </div>
          </>
        ) : null}
        <ActionRow>
          <Button disabled={pending} onClick={close}>{COPY.back}</Button>
          <Button variant={hide ? "danger" : "primary"} disabled={pending || !ready} onClick={() => setConfirming(true)}>
            {hide ? COPY.actionsHideNow : COPY.actionsRestoreNow}
          </Button>
        </ActionRow>
      </div>
    );
  }
  const danger = [
    hidden !== true ? (
      <Button key="hide" variant="danger" disabled={pending} onClick={() => setMode("hide")}>
        {COPY.actionsHideNow}
      </Button>
    ) : null,
    canBanAccounts ? (
      <Button key="ban" variant="danger" disabled={pending} onClick={() => setMode("ban")}>
        {COPY.actionsBanAuthor}
      </Button>
    ) : null,
  ].filter(Boolean);
  return (
    <div className="stack">
      {status}
      <ActionRow danger={danger.length > 0 ? danger : undefined}>
        {extra}
        {hidden !== false ? (
          <Button disabled={pending} onClick={() => setMode("restore")}>
            {COPY.actionsRestoreNow}
          </Button>
        ) : null}
      </ActionRow>
      {!canBanAccounts ? <span className="muted small">{COPY.soloModeOff}</span> : null}
    </div>
  );
}
