import type { HapticKind } from "../../lib/hapticFeedback";

type Track<P> = (event: string, properties?: P) => void;

// These events fire once per confirmed user action and never on failure, so
// the feedback follows them instead of reaching into the shared hooks.
const EVENT_HAPTICS: Record<string, HapticKind> = {
  reply_sent: "send",
  spot_created: "publish",
  spot_like_toggled: "toggle",
  spot_save_toggled: "toggle",
  spot_scheduled: "publish",
};

// A post whose pin lands is felt when the pin touches the map (usePinLanding),
// not when the server answers. The landing is marked right after the event,
// in the same task, so the choice waits for its end (webapp actionHaptic.ts).
type Landing = { held: () => string | null };

export function withActionHaptics<P>(track: Track<P>, play: (kind: HapticKind) => void, landing?: Landing): Track<P> {
  return (event, properties) => {
    const kind = EVENT_HAPTICS[event];
    if (kind === "publish" && landing) {
      void Promise.resolve().then(() => {
        if (!landing.held()) play(kind);
      });
    } else if (kind) play(kind);
    track(event, properties);
  };
}
