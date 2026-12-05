import React from "react";

import { RulesStep } from "../legal/RulesStep";
import { LegalSheet } from "../view/LegalSheet";
import type { SlotContext } from "./shellSlots";

export type LegalSlotContext = SlotContext<typeof LegalSheet> &
  SlotContext<typeof RulesStep> & { legalAcceptedAt: string | null; legalGateOpen: boolean; legalOpen: boolean; readOnlyGuest: boolean };

// The rules step whenever an account has something to accept (the gate, or not
// accepted yet); the documents view to read them again. A guest always gets
// the documents view: never asked to sign in from here (web LegalSheet.tsx).
export function LegalSlot({ ctx }: { ctx: LegalSlotContext }) {
  if (!ctx.legalOpen && !ctx.legalGateOpen) return null;
  const reading = ctx.readOnlyGuest || (!ctx.legalGateOpen && !!ctx.legalAcceptedAt);
  return reading ? <LegalSheet ctx={ctx} /> : <RulesStep ctx={ctx} />;
}
