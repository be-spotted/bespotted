import React, { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

type Touches = {
  inside: () => void;
  setPutAway: (putAway: (() => void) | null) => void;
};

const NOOP: Touches = { inside: () => undefined, setPutAway: () => undefined };
const TouchesContext = createContext<Touches>(NOOP);

// Android keeps a focused field focused when the screen is touched elsewhere.
// A touch bubbles from the view under the finger up to this root, so the
// search pill marks its own touches on the way and the root puts the field away
// for the rest (the map, the list, the bars).
export function SearchOutsideTouch({ children, style }: { children: ReactNode; style: StyleProp<ViewStyle> }) {
  const state = useRef({ inside: false, putAway: null as (() => void) | null });
  const touches = useMemo<Touches>(
    () => ({
      inside: () => {
        state.current.inside = true;
      },
      setPutAway: (putAway) => {
        state.current.putAway = putAway;
      },
    }),
    [],
  );
  return (
    <TouchesContext.Provider value={touches}>
      <View
        collapsable={false}
        style={style}
        onTouchStart={() => {
          const wasInside = state.current.inside;
          state.current.inside = false;
          if (!wasInside) state.current.putAway?.();
        }}
      >
        {children}
      </View>
    </TouchesContext.Provider>
  );
}

// `putAway` is null while the field is not shown. Returns the handler the pill
// puts on its own view.
export function useSearchOutsideTouch(putAway: (() => void) | null) {
  const touches = useContext(TouchesContext);
  const latest = useRef(putAway);
  latest.current = putAway;
  const active = !!putAway;
  useEffect(() => {
    touches.setPutAway(active ? () => latest.current?.() : null);
    return () => touches.setPutAway(null);
  }, [active, touches]);
  return touches;
}
