export const BAN_REASON_MAX = 240;
export const BAN_NOTE_MAX = 500;
export const SHADOWBAN_REASON = "spam";

export const singleLine = (value: string, max: number) =>
  value.replace(/[\r\n]/g, " ").slice(0, max);

export const banDraftReady = (reason: string, note: string) =>
  reason.trim().length >= 2 && note.trim().length >= 2;
