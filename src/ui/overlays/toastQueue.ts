// The toast rules of webapp/src/ui/Toast.tsx and SnackbarHost.tsx: one line,
// at most one action, one toast visible at a time from a queue, 4 seconds,
// held while a finger is on it. A text already waiting is not queued again.
// Which texts are errors or redundant (webapp toastMessages.ts) is decided by
// the caller, through `ToastClassifier`.
export type ToastTone = "info" | "error";

export type ToastItem = {
  id: number;
  text: string;
  tone: ToastTone;
  action?: { label: string; onPress: () => void };
};

export type ToastClassifier = (text: string) => ToastTone | "redundant";

export const TOAST_SHOW_MS = 4_000;
// A text that says how to fix something wraps to more lines and needs longer.
const LONG_TEXT = 48;
const LONG_SHOW_MS = 8_000;
// A text with a phone number (a crisis helpline after a held post) stays until
// it is tapped: nobody can copy a number in a few seconds.
const PHONE_NUMBER = /\d{3}[ -]?\d{2,3}[ -]?\d{2,4}/;

export const toastShowMs = (text: string): number | null =>
  PHONE_NUMBER.test(text) ? null : text.length > LONG_TEXT ? LONG_SHOW_MS : TOAST_SHOW_MS;

export const enqueueToast = (
  queue: readonly ToastItem[],
  item: ToastItem,
): readonly ToastItem[] => (queue.some((waiting) => waiting.text === item.text) ? queue : [...queue, item]);

export const dismissToast = (queue: readonly ToastItem[], id: number): readonly ToastItem[] =>
  queue.filter((item) => item.id !== id);

export const currentToast = (queue: readonly ToastItem[]): ToastItem | null => queue[0] ?? null;

export const classifyToast = (
  text: string,
  classify: ToastClassifier | undefined,
  tone: ToastTone | undefined,
): ToastTone | "redundant" => tone ?? classify?.(text) ?? "info";
