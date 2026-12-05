const listeners = new Set();

export const AppState = {
  currentState: "active",
  addEventListener(_event, listener) {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  },
  emit(state) {
    AppState.currentState = state;
    for (const listener of listeners) listener(state);
  },
};
