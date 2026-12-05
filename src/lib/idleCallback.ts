// React Native sets these up at runtime (Libraries/Core/setUpTimers.js) but
// declares no type for them.
type IdleGlobals = {
  requestIdleCallback: (callback: () => void) => number;
  cancelIdleCallback: (handle: number) => void;
};

export const { requestIdleCallback, cancelIdleCallback } = globalThis as unknown as IdleGlobals;
