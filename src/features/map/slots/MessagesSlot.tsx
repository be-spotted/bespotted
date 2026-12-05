import React from "react";

import { MessagesSheet } from "../../messages/MessagesSheet";
import type { SlotContext } from "./shellSlots";

export type MessagesSlotContext = SlotContext<typeof MessagesSheet>;

export function MessagesSlot({ ctx }: { ctx: MessagesSlotContext }) {
  return <MessagesSheet ctx={ctx} />;
}
