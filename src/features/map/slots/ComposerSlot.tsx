import React from "react";

import { ComposerSheet } from "../view/ComposerSheet";
import type { SlotContext } from "./shellSlots";

export type ComposerSlotContext = SlotContext<typeof ComposerSheet>;

export function ComposerSlot({ ctx }: { ctx: ComposerSlotContext }) {
  return <ComposerSheet ctx={ctx} />;
}
