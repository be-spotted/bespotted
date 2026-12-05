import { useLayoutEffect } from "react";

import { setBootSplashVisible } from "./bootSplash";

export function useBootSplash(visible: boolean) {
  useLayoutEffect(() => {
    setBootSplashVisible(visible);
  }, [visible]);
}
