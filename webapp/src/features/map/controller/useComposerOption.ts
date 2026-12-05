import { useEffect, useState } from "react";

import type { ComposerOption } from "@shared/features/spots/composerChips";

export type { ComposerOption };

// The one date and time picker open under the composer's chip row ("Inny
// termin…" or a custom end). It lives with the map state so Escape and Back
// close it before they close the composer.
export function useComposerOption({ composer }: { composer: boolean }) {
  const [composerOption, setComposerOption] = useState<ComposerOption | null>(null);
  useEffect(() => {
    if (!composer) setComposerOption(null);
  }, [composer]);
  return { composerOption, setComposerOption };
}
