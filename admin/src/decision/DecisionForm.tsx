import { useState } from "react";

import { availableActions, isAccountAction } from "@shared/features/moderation/inboxModel";
import { hideGroundReady, type HideGround } from "@shared/features/moderation/moderationRules";
import type {
  AccountBanInput,
  ModerationAction,
  ModerationInboxItem,
  ModerationInboxTab,
  RestrictionKind,
} from "@shared/features/moderation/types";

import { COPY } from "../copy";
import type { ReviewDraft } from "../inbox/useItemActions";
import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";
import { Checkbox, TextField } from "../ui/Field";
import { AccountForm } from "./AccountForm";
import { ConfirmStep } from "./ConfirmStep";
import { HideGroundFields, groundSummary, type HideGroundDraft } from "./HideGroundFields";

const NOTE_MAX = 500;

type Props = {
  canBanAccounts: boolean;
  id: string;
  item: ModerationInboxItem;
  pending: boolean;
  tab: ModerationInboxTab;
  onRun: (draft: ReviewDraft) => Promise<boolean>;
};

// Mirrors the web app's DecisionPanel. Hide and restore ask once more before
// they run; ban and unban confirm inside the account form.
export function DecisionForm({ canBanAccounts, id, item, pending, tab, onRun }: Props) {
  const [note, setNote] = useState("");
  const [notifyAuthor, setNotifyAuthor] = useState(true);
  const [ground, setGround] = useState<HideGroundDraft>({});
  const [accountForm, setAccountForm] = useState<"ban" | "unban" | null>(null);
  const [confirming, setConfirming] = useState<"hide" | "restore" | null>(null);
  const actions = availableActions(item, tab, canBanAccounts);
  const reviewActions = actions.filter((action) => !isAccountAction(action));
  const accountAction = actions.find(isAccountAction);
  const terminal = !actions.includes("claim");
  const shadowed =
    ("kind" in item && item.kind === "shadow") ||
    ("targetAuthorShadowed" in item && item.targetAuthorShadowed === true);

  const runReview = (action: ModerationAction) =>
    void onRun({
      action,
      note: note.trim(),
      notifyAuthor,
      ground: action === "hide" ? (ground as HideGround) : undefined,
    });
  const runAccount = (action: "ban" | "unban") => (input: AccountBanInput & { kind: RestrictionKind }) =>
    void onRun({
      action,
      note: input.note,
      reason: input.reason,
      kind: input.kind,
      ground: input.rule ? { rule: input.rule, legalBasis: input.legalBasis } : undefined,
    });

  if (tab === "restricted" || accountForm) {
    const mode = tab === "restricted" ? "unban" : (accountForm ?? "unban");
    return (
      <AccountForm
        mode={mode}
        pending={pending}
        shadowed={shadowed}
        onCancel={tab === "restricted" ? undefined : () => setAccountForm(null)}
        onSubmit={runAccount(mode)}
      />
    );
  }
  if (confirming) {
    const hide = confirming === "hide";
    return (
      <ConfirmStep
        title={hide ? COPY.hideConfirmTitle : COPY.restoreConfirmTitle}
        body={hide ? COPY.hideConfirmBody : COPY.restoreConfirmBody}
        details={[...(hide ? groundSummary(ground) : []), note.trim(), ...(hide ? [notifyAuthor ? COPY.notifyYes : COPY.notifyNo] : [])]}
        confirmLabel={COPY[confirming]}
        danger={hide}
        pending={pending}
        onBack={() => setConfirming(null)}
        onConfirm={() => runReview(confirming)}
      />
    );
  }
  const disabledFor = (action: ModerationAction) =>
    pending || (terminal && note.trim().length < 2) || (action === "hide" && !hideGroundReady(ground));
  const runOrConfirm = (action: ModerationAction) =>
    action === "hide" || action === "restore" ? setConfirming(action) : runReview(action);
  const safeActions = reviewActions.filter((action) => action !== "hide");
  const dangerButtons = [
    ...(reviewActions.includes("hide")
      ? [
          <Button key="hide" variant="danger" disabled={disabledFor("hide")} onClick={() => runOrConfirm("hide")}>
            {COPY.hide}
          </Button>,
        ]
      : []),
    ...(accountAction === "ban"
      ? [
          <Button key="ban" variant="danger" disabled={pending} onClick={() => setAccountForm("ban")}>
            {COPY.ban}
          </Button>,
        ]
      : []),
  ];
  return (
    <div className="form">
      {terminal ? (
        <TextField
          label={COPY.operatorNote}
          value={note}
          counter={{ max: NOTE_MAX }}
          placeholder={COPY.notePlaceholder}
          onChange={(text) => setNote(text.replace(/[\r\n]/g, " ").slice(0, NOTE_MAX))}
        />
      ) : null}
      {actions.includes("hide") ? (
        <>
          <HideGroundFields disabled={pending} id={id} value={ground} onChange={setGround} />
          <div className="stack">
            <Checkbox label={COPY.notifyAuthor} checked={notifyAuthor} disabled={pending} onChange={setNotifyAuthor} />
            {!notifyAuthor ? <span className="muted small">{COPY.notifyAuthorHint}</span> : null}
          </div>
        </>
      ) : null}
      <ActionRow danger={dangerButtons.length > 0 ? dangerButtons : undefined}>
        {safeActions.map((action) => (
          <Button
            key={action}
            variant={action === "confirm" ? "primary" : "default"}
            busy={pending}
            disabled={disabledFor(action)}
            onClick={() => runOrConfirm(action)}
          >
            {COPY[action]}
          </Button>
        ))}
        {accountAction === "unban" ? (
          <Button disabled={pending} onClick={() => setAccountForm("unban")}>
            {shadowed ? COPY.unshadow : COPY.unban}
          </Button>
        ) : null}
      </ActionRow>
      {accountAction === "ban" && actions.includes("hide") ? (
        <span className="muted small">{COPY.banBeforeHideHint}</span>
      ) : null}
      {tab === "automated" && actions.includes("approve") ? (
        <span className="muted small">{COPY.approvedHint}</span>
      ) : null}
    </div>
  );
}
