import React from "react";

import { SettingsSheet } from "../view/SettingsSheet";
import type { SlotContext } from "./shellSlots";

export type SettingsSlotContext = SlotContext<typeof SettingsSheet>;

export function SettingsSlot({ ctx }: { ctx: SettingsSlotContext }) {
  return <SettingsSheet ctx={ctx} />;
}
