// The one line that joins a reply to what it answers, in the feed's reply
// preview and in the open post's replies (styles/thread.css):
// down: from under an avatar to the end of its row.
// through: the full height of a reply whose later siblings it passes.
// elbow: from the line into a nested reply's avatar.
// bridge: across the gap between a post and its reply preview.
export type ThreadLinePart = "down" | "through" | "elbow" | "bridge";

export function ThreadLine({ part }: { part: ThreadLinePart }) {
  return <span className={`thread-line ${part}`} aria-hidden="true" />;
}
