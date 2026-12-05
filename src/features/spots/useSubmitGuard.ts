import { useEffect, useRef, useState } from "react";

import { createSubmitGuard, type SubmitGuard } from "./submitGuard";

export function useSubmitGuard() {
  const [busy, setBusy] = useState(false);
  const guardRef = useRef<SubmitGuard | null>(null);
  if (!guardRef.current) {
    guardRef.current = createSubmitGuard({ onBusyChange: setBusy });
  }
  const guard = guardRef.current;
  useEffect(() => () => guard.release(), [guard]);
  return { busy, run: guard.run };
}
