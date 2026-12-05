import { useEffect, useRef, useState, type ComponentType } from "react";

// A component kept out of the first bundle. Unlike React.lazy it needs no
// Suspense boundary, so nothing waits for React's fallback throttle: once the
// file is in, the component shows in the same render.
export type LazyComponent<P> = {
  preload: () => Promise<ComponentType<P>>;
  loaded: () => ComponentType<P> | null;
};

export function lazyComponent<P>(load: () => Promise<ComponentType<P>>): LazyComponent<P> {
  let component: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  return {
    loaded: () => component,
    preload: () =>
      (pending ??= load().then(
        (loaded) => (component = loaded),
        (error: unknown) => {
          pending = null;
          throw error;
        },
      )),
  };
}

// The component once its file is in. `wanted` starts the download; a file
// already fetched on idle or on intent is used at once. A failed download is
// tried again the next time the component is wanted.
export function useLazyComponent<P>(
  lazy: LazyComponent<P>,
  wanted: boolean,
  onError?: () => void,
): ComponentType<P> | null {
  const [, setLoaded] = useState(0);
  const errorRef = useRef(onError);
  errorRef.current = onError;
  const component = lazy.loaded();
  useEffect(() => {
    if (component || !wanted) return;
    let live = true;
    lazy.preload().then(
      () => live && setLoaded((count) => count + 1),
      () => live && errorRef.current?.(),
    );
    return () => {
      live = false;
    };
  }, [component, lazy, wanted]);
  return component;
}
