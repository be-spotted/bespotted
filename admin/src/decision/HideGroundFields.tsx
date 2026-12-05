import {
  ILLEGAL_CONTENT_RULE,
  LEGAL_BASIS_MAX,
  MODERATION_RULES,
  RULE_LABELS,
  type HideGround,
} from "@shared/features/moderation/moderationRules";

import { COPY } from "../copy";
import { ChoiceGroup, TextField } from "../ui/Field";

export type HideGroundDraft = Partial<HideGround>;

type Props = {
  disabled: boolean;
  id: string;
  value: HideGroundDraft;
  onChange: (value: HideGroundDraft) => void;
};

export const groundSummary = (ground: HideGroundDraft) =>
  [
    ground.rule ? `${COPY.quickRule}: ${RULE_LABELS.pl[ground.rule]}` : "",
    ground.rule === ILLEGAL_CONTENT_RULE && ground.legalBasis ? `${COPY.legalBasis}: ${ground.legalBasis}` : "",
  ].filter(Boolean);

const RULE_OPTIONS = MODERATION_RULES.map((rule) => ({ value: rule, label: RULE_LABELS.pl[rule] }));

export function HideGroundFields({ disabled, id, value, onChange }: Props) {
  return (
    <ChoiceGroup
      legend={COPY.hideRule}
      name={`rule-${id}`}
      options={RULE_OPTIONS}
      value={value.rule}
      disabled={disabled}
      columns
      hint={COPY.hideRuleHint}
      onChange={(rule) => onChange({ ...value, rule })}
    >
      {value.rule === ILLEGAL_CONTENT_RULE ? (
        <TextField
          label={COPY.legalBasis}
          value={value.legalBasis ?? ""}
          maxLength={LEGAL_BASIS_MAX}
          placeholder={COPY.legalBasisPlaceholder}
          onChange={(text) => onChange({ ...value, legalBasis: text.replace(/[\r\n]/g, " ").slice(0, LEGAL_BASIS_MAX) })}
        />
      ) : null}
    </ChoiceGroup>
  );
}
