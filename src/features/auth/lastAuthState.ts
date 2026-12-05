import AsyncStorage from "@react-native-async-storage/async-storage";

// What Clerk last answered on this device, so the next start paints the right
// map before Clerk answers again (authShape.ts). "Signed out" paints the guest
// map. "Signed in" with who it was paints that member's map, which waits for
// Clerk only for its requests. A missing or older value waits for Clerk.
const STORE = "bespotted.auth.lastState.v1";
const SIGNED_OUT = "signed-out";

// The few account fields the map draws before Clerk answers, kept on the
// device only.
export type MemberSnapshot = {
  id: string;
  fullName: string | null;
  firstName: string | null;
  hasImage: boolean;
  imageUrl: string;
};

export type LastAuth = { signedOut: boolean; member: MemberSnapshot | null };

const NOTHING: LastAuth = { signedOut: false, member: null };

const text = (value: unknown) => (typeof value === "string" ? value : null);

export function parseLastAuth(value: string | null): LastAuth {
  if (value === SIGNED_OUT) return { signedOut: true, member: null };
  if (!value?.startsWith("{")) return NOTHING;
  try {
    const user = (JSON.parse(value) as { member?: Record<string, unknown> } | null)?.member;
    const id = text(user?.id);
    if (!user || !id) return NOTHING;
    return {
      signedOut: false,
      member: { id, fullName: text(user.fullName), firstName: text(user.firstName), hasImage: user.hasImage === true, imageUrl: text(user.imageUrl) ?? "" },
    };
  } catch {
    return NOTHING;
  }
}

let reading: Promise<LastAuth> | null = null;
let known: LastAuth | undefined;

export const readLastAuth = () =>
  (reading ??= AsyncStorage.getItem(STORE).then(
    (value) => (known ??= parseLastAuth(value)),
    () => (known ??= NOTHING),
  ));

// The hint when it was already read, for the first render.
export const lastAuthNow = () => known;

export const rememberAuthState = (member: MemberSnapshot | null, signedIn = !!member) => {
  known = signedIn ? { signedOut: false, member } : { signedOut: true, member: null };
  const value = !signedIn ? SIGNED_OUT : member ? JSON.stringify({ member }) : "signed-in";
  void AsyncStorage.setItem(STORE, value).catch(() => undefined);
};
