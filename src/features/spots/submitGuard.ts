export const SUBMIT_WATCHDOG_MS = 30000;

export type SubmitGuardOptions = {
  watchdogMs?: number;
  onBusyChange?: (busy: boolean) => void;
};

export type SubmitGuard = {
  run: (task: () => Promise<unknown>) => Promise<boolean>;
  release: () => void;
  isBusy: () => boolean;
};

// The lock is a plain variable, not React state: a fast double tap fires
// before a state update can render. The watchdog frees the lock when a
// request never settles, so a hung network call cannot block sending forever.
export function createSubmitGuard({
  watchdogMs = SUBMIT_WATCHDOG_MS,
  onBusyChange,
}: SubmitGuardOptions = {}): SubmitGuard {
  let holder = 0;
  let active = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const free = (token: number) => {
    if (!active || token !== holder) return;
    active = false;
    if (timer) clearTimeout(timer);
    timer = null;
    onBusyChange?.(false);
  };

  const run = async (task: () => Promise<unknown>) => {
    if (active) return false;
    active = true;
    holder += 1;
    const token = holder;
    onBusyChange?.(true);
    timer = setTimeout(() => free(token), watchdogMs);
    try {
      await task();
      return true;
    } finally {
      free(token);
    }
  };

  return { run, release: () => free(holder), isBusy: () => active };
}

export const isNewById = (
  known: ReadonlyArray<{ id: string }>,
  item: { id: string },
) => !known.some((entry) => entry.id === item.id);
