import { Badge } from "../ui/Badge";
import { DECISION_LABELS, FIELD_LABELS, JUDGE_OUTCOME_LABELS, LAB_COPY, LAYER_LABELS } from "./labCopy";
import { decisionTone } from "./labModel";
import type { DryRunResult, FieldTrace } from "./labTypes";

export function DryRunView({ result }: { result: DryRunResult }) {
  const answer = result.authorAnswer;
  return (
    <div className="lab-result" aria-live="polite">
      <div className="lab-verdict">
        <Badge tone={decisionTone(result.decision)}>{DECISION_LABELS[result.decision]}</Badge>
        <span className="muted small">
          {LAB_COPY.decidedBy}: {LAYER_LABELS[result.decidedBy]} · {LAB_COPY.notesUsed[result.notes]} ·{" "}
          {LAB_COPY.millis(result.millis)}
        </span>
      </div>
      <dl className="lab-answer">
        <dt>{LAB_COPY.authorSees}</dt>
        <dd>{answer ? `${answer.status}: ${answer.body.error ?? ""}` : LAB_COPY.nothingShown}</dd>
        {answer?.body.rule ? (
          <>
            <dt>{LAB_COPY.rule}</dt>
            <dd><code>{answer.body.rule}</code></dd>
          </>
        ) : null}
      </dl>
      {result.fields.map((field) => <FieldLayers key={field.field} field={field} />)}
      {result.skippedFields.length > 0 ? (
        <p className="muted small">
          {LAB_COPY.skipped}: {result.skippedFields.map((name) => FIELD_LABELS[name] ?? name).join(", ")}
        </p>
      ) : null}
    </div>
  );
}

function FieldLayers({ field }: { field: FieldTrace }) {
  const { rules, guard, judge } = field;
  return (
    <section className="lab-field" aria-label={FIELD_LABELS[field.field] ?? field.field}>
      <div className="lab-field-head">
        <strong>{FIELD_LABELS[field.field] ?? field.field}</strong>
        <Badge tone={decisionTone(field.result)}>{DECISION_LABELS[field.result]}</Badge>
      </div>
      <ol className="lab-layers">
        <li>
          <span className="lab-layer-name">{LAB_COPY.rules}</span>
          <span>
            {rules ? (rules.fired.length > 0 ? rules.fired.map((rule) => `${rule.name} (${rule.verdict})`).join(", ") : LAB_COPY.noRuleFired) : LAB_COPY.notAsked}
            {rules?.termsRule ? <> · <code>{rules.termsRule}</code></> : null}
          </span>
        </li>
        <li>
          <span className="lab-layer-name">{LAB_COPY.guard}</span>
          {guard ? (
            <span className="lab-scores">
              {guard.local ? <Badge tone={guard.local.outcome === "flagged" ? "danger" : "neutral"}>{guard.local.outcome}{guard.local.severity ? `: ${guard.local.severity}` : ""}</Badge> : null}
              {(guard.scores ?? []).map((score) => (
                <span key={score.label} className={score.overThreshold ? "lab-score lab-score-over" : "lab-score"}>
                  {score.label} {score.probability.toFixed(3)}
                </span>
              ))}
              <span className="muted small">
                {LAB_COPY.threshold} {guard.threshold} · {LAB_COPY.millis(guard.millis)}
              </span>
            </span>
          ) : (
            <span className="muted">{LAB_COPY.notAsked}</span>
          )}
        </li>
        <li>
          <span className="lab-layer-name">{LAB_COPY.judge}</span>
          {judge ? (
            <span>
              {judge.category ? <Badge tone={judge.holds ? "danger" : "neutral"}>{judge.category}</Badge> : null}{" "}
              {JUDGE_OUTCOME_LABELS[judge.outcome] ?? judge.outcome} · {LAB_COPY.millis(judge.millis)}
              {judge.cached ? ` · ${LAB_COPY.fromCache}` : ""}
            </span>
          ) : (
            <span className="muted">{field.judgeConfigured ? LAB_COPY.notAsked : LAB_COPY.notConfigured}</span>
          )}
        </li>
        {field.withoutJudge && field.withoutJudge !== field.result ? (
          <li>
            <span className="lab-layer-name">{LAB_COPY.withoutJudge}</span>
            <span>{DECISION_LABELS[field.withoutJudge]}</span>
          </li>
        ) : null}
      </ol>
      {guard && guard.classified !== field.checkedText ? (
        <p className="muted small pre">{LAB_COPY.guardRead}: {guard.classified}</p>
      ) : null}
    </section>
  );
}
