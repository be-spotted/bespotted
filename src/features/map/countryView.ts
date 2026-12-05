import { useSyncExternalStore } from "react";

import { valueStore } from "../../lib/valueStore";

// Whether the map shows the country level, and which city a row, a card or a
// square points at. Outside React state, so a level switch or a hover
// re-renders only the parts that read it, never the whole map screen.
type CountryView = { shown: boolean; highlighted: string | null };

const view = valueStore<CountryView>({ shown: false, highlighted: null });

const update = (next: Partial<CountryView>) => {
  const current = view.get();
  const merged = { ...current, ...next };
  if (merged.shown !== current.shown || merged.highlighted !== current.highlighted) view.set(merged);
};

export const countryView = {
  get: view.get,
  setShown: (shown: boolean) => update(shown ? { shown } : { shown, highlighted: null }),
  setHighlighted: (highlighted: string | null) => update({ highlighted }),
  subscribe: view.subscribe,
};

export const useCountryShown = () => useSyncExternalStore(view.subscribe, () => view.get().shown);

export const useIsHighlightedCity = (name: string) => useSyncExternalStore(view.subscribe, () => view.get().highlighted === name);
