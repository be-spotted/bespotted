import { useState, type ReactNode } from "react";

import { RULE_LABELS, hideGroundReady, type HideGround } from "@shared/features/moderation/moderationRules";
import { quickLabels, type QuickDecision, type QuickVerdict } from "@shared/features/moderation/quickDecision";

import { COPY } from "../copy";
import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";
import { ConfirmStep } from "./ConfirmStep";
import { HideGroundFields, groundSummary, type HideGroundDraft } from "./HideGroundFields";

type Props = {
  busy: boolean;
  decision: QuickDecision;
  id: string;
  // Shown next to OK while no step is open, such as the full form toggle.
  extra?: ReactNode;
  onDecide: (verdict: QuickVerdict, ground?: HideGround) => Promise<boolean>;
};

// The one-click OK and Not OK of the web inbox. Not OK on published content
// hides it, so it asks first, and asks for the rule when none follows from
// the report reason.
export function QuickBar({ busy, decision, id, extra, onDecide }: Props) {
  const [step, setStep] = useState<"idle" | "pick" | "confirm">("idle");
  const [ground, setGround] = useState<HideGroundDraft>(() =>
    decision.kind === "published" && decision.rule ? { rule: decision.rule } : {},
  );
  const labels = quickLabels(decision, COPY);
  const hides = decision.kind === "published";

  const decide = async (verdict: QuickVerdict) => {
    const saved = await onDecide(verdict, verdict === "notOk" && hides ? (ground as HideGround) : undefined);
    if (!saved) setStep("idle");
  };
  const notOk = () => {
    if (!hides) void decide("notOk");
    else setStep(hideGroundReady(ground) ? "confirm" : "pick");
  };

  if (step === "confirm") {
    return (
      <ConfirmStep
        title={COPY.hideConfirmTitle}
        body={COPY.hideConfirmBody}
        details={[...groundSummary(ground), COPY.notifyYes]}
        confirmLabel={labels.notOk}
        danger
        pending={busy}
        onBack={() => setStep("idle")}
        onConfirm={() => void decide("notOk")}
      />
    );
  }
  if (step === "pick") {
    return (
      <div className="form">
        <HideGroundFields disabled={busy} id={`quick-${id}`} value={ground} onChange={setGround} />
        <ActionRow>
          <Button disabled={busy} onClick={() => setStep("idle")}>{COPY.back}</Button>
          <Button variant="danger" disabled={busy || !hideGroundReady(ground)} onClick={() => setStep("confirm")}>
            {labels.notOk}
          </Button>
        </ActionRow>
      </div>
    );
  }
  return (
    <div className="stack">
      {decision.kind === "published" && decision.rule ? (
        <span className="rule-line">{COPY.quickRule}: {RULE_LABELS.pl[decision.rule]}</span>
      ) : null}
      <ActionRow
        danger={
          <Button variant="danger" disabled={busy} onClick={notOk}>
            {labels.notOk}
          </Button>
        }
      >
        <Button variant="primary" disabled={busy} onClick={() => void decide("ok")}>
          {labels.ok}
        </Button>
        {extra}
      </ActionRow>
    </div>
  );
}
