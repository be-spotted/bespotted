import React from "react";

import type { AppLanguage } from "../../../app/types";
import { EmptyState } from "../../../ui/lists/EmptyState";
import { MAP_COPY } from "../mapCopy";

// A first load that failed with nothing to show says so in the list's place,
// with its retry (webapp/src/features/map/FeedEmpty.tsx).
export function FeedLoadError({ language, onRetry, inline = false }: { language: AppLanguage; onRetry: () => void; inline?: boolean }) {
  const copy = MAP_COPY[language];
  return <EmptyState error inline={inline} title={copy.feedLoadFailed} action={{ label: copy.feedRetry, onPress: onRetry }} />;
}
