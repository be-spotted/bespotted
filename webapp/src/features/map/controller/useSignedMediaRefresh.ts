import { useSignedMediaRefresh as useSharedSignedMediaRefresh, type ScreenSight } from "@shared/features/map/feed/useSignedMediaRefresh";

const TAB_SIGHT: ScreenSight = {
  hidden: () => document.hidden,
  watchShown: (onShown) => {
    const onVisibility = () => {
      if (!document.hidden) onShown();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  },
};

export const useSignedMediaRefresh = (input: Parameters<typeof useSharedSignedMediaRefresh>[0]) =>
  useSharedSignedMediaRefresh(input, TAB_SIGHT);
