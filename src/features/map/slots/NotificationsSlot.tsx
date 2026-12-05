import React from "react";

import { NotificationsSheet } from "../../notifications/NotificationsSheet";
import type { SlotContext } from "./shellSlots";

export type NotificationsSlotContext = SlotContext<typeof NotificationsSheet>;

export function NotificationsSlot({ ctx }: { ctx: NotificationsSlotContext }) {
  return <NotificationsSheet ctx={ctx} />;
}
