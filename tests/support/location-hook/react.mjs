let current = null;
let index = 0;

const sameDeps = (a, b) =>
  !!a && !!b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));

export function createRoot(run) {
  const root = { hooks: [], out: null, renders: 0, dirty: false, dead: false };
  root.render = () => {
    if (root.dead) return;
    current = root;
    index = 0;
    root.dirty = false;
    root.renders += 1;
    root.pending = [];
    root.out = run();
    current = null;
    for (const { slot, effect } of root.pending) {
      slot.cleanup?.();
      slot.cleanup = effect() || null;
    }
  };
  root.flush = () => {
    if (root.dirty) root.render();
  };
  root.unmount = () => {
    root.dead = true;
    for (const slot of root.hooks) slot?.cleanup?.();
  };
  return root;
}

export function useState(initial) {
  const root = current;
  const i = index++;
  if (!(i in root.hooks)) {
    root.hooks[i] = { value: typeof initial === "function" ? initial() : initial };
  }
  const slot = root.hooks[i];
  slot.set ??= (next) => {
    const value = typeof next === "function" ? next(slot.value) : next;
    if (Object.is(value, slot.value)) return;
    slot.value = value;
    root.dirty = true;
    queueMicrotask(root.flush);
  };
  return [slot.value, slot.set];
}

export function useRef(initial) {
  const i = index++;
  current.hooks[i] ??= { current: initial };
  return current.hooks[i];
}

export function useMemo(compute, deps) {
  const i = index++;
  const slot = current.hooks[i];
  if (slot && sameDeps(slot.deps, deps)) return slot.value;
  const value = compute();
  current.hooks[i] = { value, deps };
  return value;
}

export const useCallback = (fn, deps) => useMemo(() => fn, deps);

export function useEffect(effect, deps) {
  const i = index++;
  const slot = (current.hooks[i] ??= {});
  if (slot.ran && sameDeps(slot.deps, deps)) return;
  slot.ran = true;
  slot.deps = deps;
  current.pending.push({ slot, effect });
}

export const useLayoutEffect = useEffect;

export const createContext = (defaultValue) => ({ defaultValue });

export const useContext = (context) => context.defaultValue;

export const useSyncExternalStore = (_subscribe, getSnapshot) => getSnapshot();

export default { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState };
