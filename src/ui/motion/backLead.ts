// Back on an open screen can start its going back on the UI thread before
// React renders the screen closed: the screen's grow (useSheetGrow) hands in
// how it starts, the Back that closes it calls `start` first.
export type BackLead = {
  set: (start: () => void) => void;
  clear: (start: () => void) => void;
  start: () => void;
};

export function makeBackLead(): BackLead {
  let current: (() => void) | null = null;
  return {
    set: (start) => {
      current = start;
    },
    clear: (start) => {
      if (current === start) current = null;
    },
    start: () => {
      const run = current;
      current = null;
      run?.();
    },
  };
}
