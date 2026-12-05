import { useId, useState } from "react";

import {
  BAN_NOTE_MAX,
  BAN_REASON_MAX,
  SHADOWBAN_REASON,
  banDraftReady,
  singleLine,
} from "@shared/features/moderation/accountBanDraft";
import {
  hideGroundPayload,
  hideGroundReady,
  type HideGround,
} from "@shared/features/moderation/moderationRules";
import type { AccountBanInput, RestrictionKind } from "@shared/features/moderation/types";

import { COPY } from "../copy";
import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";
import { ChoiceGroup, TextField } from "../ui/Field";
import { ConfirmStep } from "./ConfirmStep";
import { groundSummary, HideGroundFields, type HideGroundDraft } from "./HideGroundFields";

const KINDS: RestrictionKind[] = ["ban", "shadow"];

type Props = {
  mode: "ban" | "unban";
  pending: boolean;
  shadowed: boolean;
  onCancel?: () => void;
  onSubmit: (input: AccountBanInput & { kind: RestrictionKind }) => void;
};

export function AccountForm({ mode, pending, shadowed, onCancel, onSubmit }: Props) {
  const id = useId();
  const [kind, setKind] = useState<RestrictionKind>("ban");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [ground, setGround] = useState<HideGroundDraft>({});
  const [confirming, setConfirming] = useState(false);
  const banning = mode === "ban";
  const shadow = banning && kind === "shadow";
  // A ban tells the user the rule (DSA Art. 17); a shadowban tells nobody.
  const statesRule = banning && !shadow;
  const finalReason = shadow ? SHADOWBAN_REASON : reason.trim();
  const ready = banDraftReady(finalReason, note) && (!statesRule || hideGroundReady(ground));
  // Shared copy keys come in four sets: ban, shadowban, unban and unshadow.
  const variant = banning ? (shadow ? "shadowban" : "ban") : shadowed ? "unshadow" : "unban";

  if (confirming) {
    return (
      <ConfirmStep
        title={COPY[`${variant}ConfirmTitle`]}
        body={COPY[`${variant}ConfirmBody`]}
        details={[...(statesRule ? groundSummary(ground) : []), finalReason, note.trim()]}
        confirmLabel={COPY[`${variant}Confirm`]}
        danger={banning}
        pending={pending}
        onBack={() => setConfirming(false)}
        onConfirm={() =>
          onSubmit({
            reason: finalReason,
            note: note.trim(),
            kind,
            ...(statesRule ? hideGroundPayload(ground as HideGround) : {}),
          })
        }
      />
    );
  }
  const submit = (
    <Button
      variant={banning ? "danger" : "primary"}
      disabled={pending || !ready}
      onClick={() => setConfirming(true)}
    >
      {COPY[variant]}
    </Button>
  );
  return (
    <div className="form">
      {banning ? (
        <ChoiceGroup
          legend={COPY.banKind}
          name={`ban-kind-${id}`}
          options={KINDS.map((value) => ({ value, label: value === "shadow" ? COPY.banKindShadow : COPY.banKindBan }))}
          value={kind}
          hint={COPY.shadowbanHint}
          onChange={setKind}
        />
      ) : null}
      {statesRule ? (
        <HideGroundFields disabled={pending} id={`ban-${id}`} value={ground} onChange={setGround} />
      ) : null}
      {shadow ? (
        <p className="muted">{COPY.shadowbanReason}</p>
      ) : (
        <TextField
          label={banning ? COPY.banReason : COPY.unbanReason}
          value={reason}
          counter={{ max: BAN_REASON_MAX }}
          placeholder={banning ? COPY.banReasonPlaceholder : COPY.unbanReasonPlaceholder}
          onChange={(text) => setReason(singleLine(text, BAN_REASON_MAX))}
        />
      )}
      <TextField
        label={COPY.banNote}
        value={note}
        counter={{ max: BAN_NOTE_MAX }}
        placeholder={COPY.banNotePlaceholder}
        onChange={(text) => setNote(singleLine(text, BAN_NOTE_MAX))}
      />
      <ActionRow danger={banning ? submit : undefined}>
        {onCancel ? <Button onClick={onCancel}>{COPY.back}</Button> : null}
        {banning ? null : submit}
      </ActionRow>
    </div>
  );
}
