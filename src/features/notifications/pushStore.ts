import { useStoreValue, valueStore } from "../../lib/valueStore";
import type { PushPermission } from "./pushPreferences";

export type PushError = "" | "unavailable" | "failed";

export type PushSnapshot = {
  supported: boolean;
  userId: string;
  enabled: boolean;
  permission: PushPermission;
  busy: boolean;
  error: PushError;
  promptVisible: boolean;
};

export type PushActions = {
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  dismissPrompt: () => Promise<void>;
};

const initialSnapshot: PushSnapshot = {
  supported: false,
  userId: "",
  enabled: false,
  permission: "undetermined",
  busy: false,
  error: "",
  promptVisible: false,
};

const noAction = async () => undefined;
const snapshot = valueStore(initialSnapshot);
let actions: PushActions = { enable: noAction, disable: noAction, dismissPrompt: noAction };

export function setPushSnapshot(patch: Partial<PushSnapshot>) {
  snapshot.set({ ...snapshot.get(), ...patch });
}

export function setPushActions(next: PushActions | null) {
  actions = next ?? { enable: noAction, disable: noAction, dismissPrompt: noAction };
}

export const usePushSnapshot = () => useStoreValue(snapshot);

export const pushActions = (): PushActions => actions;
