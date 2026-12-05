type Subscription = { remove: () => void };

export const Platform = {
  OS: "web" as const,
  select<T>(spec: { web?: T; default?: T }) {
    return spec.web ?? spec.default;
  },
};

export const Keyboard = {
  dismiss() {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  },
};

export const BackHandler = {
  addEventListener(_event: string, _handler: () => boolean): Subscription {
    return { remove() {} };
  },
};

export const AppState = {
  get currentState() {
    return document.visibilityState === "visible" ? "active" : "background";
  },
  addEventListener(
    _event: "change",
    listener: (state: "active" | "background") => void,
  ): Subscription {
    const handler = () =>
      listener(document.visibilityState === "visible" ? "active" : "background");
    document.addEventListener("visibilitychange", handler);
    return {
      remove: () => document.removeEventListener("visibilitychange", handler),
    };
  },
};
