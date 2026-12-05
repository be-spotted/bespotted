import React from "react";

import { ProfileSheet } from "../view/ProfileSheet";
import { EditProfileSheet } from "../../profile/EditProfileSheet";
import { SavedSpotsSheet } from "../../profile/SavedSpotsSheet";
import type { SlotContext } from "./shellSlots";

export type ProfileSlotContext = SlotContext<typeof ProfileSheet> &
  SlotContext<typeof EditProfileSheet> &
  SlotContext<typeof SavedSpotsSheet>;

export function ProfileSlot({ ctx }: { ctx: ProfileSlotContext }) {
  return (
    <>
      <ProfileSheet ctx={ctx} />
      <EditProfileSheet ctx={ctx} />
      <SavedSpotsSheet ctx={ctx} />
    </>
  );
}
