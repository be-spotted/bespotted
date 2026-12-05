import { useCallback, useState } from "react";

// A guest reads profiles through the public routes. A backend without them
// answers 401 or 404, and the guest then gets a plain empty state instead.
export function useGuestProfiles() {
  const [guestProfilesMissing, setGuestProfilesMissing] = useState(false);
  const onGuestProfilesMissing = useCallback(() => setGuestProfilesMissing(true), []);
  return { guestProfiles: !guestProfilesMissing, guestProfilesMissing, onGuestProfilesMissing };
}
