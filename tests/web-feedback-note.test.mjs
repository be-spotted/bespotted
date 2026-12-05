import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(path.join(root, file), "utf8");

const { SUPPORT_COPY } = await import("../src/features/moderation/supportCopy.ts");

test("the feedback form is a note with nothing to choose first", () => {
  const note = read("webapp/src/features/moderation/FeedbackNote.tsx");
  // No kind is chosen at the start, and no choice is sent as "other".
  assert.match(note, /useState<Kind \| null>\(null\)/);
  assert.match(note, /ctx\.submitFeedback\(kind \?\? "other", message\)/);
  // One text: no label, example or privacy warning beside the question.
  assert.doesNotMatch(note, /feedbackPrivacy|feedbackFieldLabel|bugPrompt|ideaPrompt|segmented/);
  assert.doesNotMatch(note, /<Sheet\b/);
  // The shared chip and the one filled primary button.
  assert.match(note, /option-chip md-label-medium/);
  assert.match(note, /<Button\s+mode="contained"/);
});

test("a tap beside the note closes it only while it is empty", () => {
  const note = read("webapp/src/features/moderation/FeedbackNote.tsx");
  assert.match(note, /if \(!open \|\| !empty\) return;/);
  // The control it hangs on keeps its own click, and a phone sheet opened
  // later takes the note away.
  assert.match(note, /closest\?\.\("\[data-feedback-anchor\]"\)/);
  assert.match(note, /if \(open && covered && !wasCovered\.current\) closeFeedback\(\);/);
  // A tap on the avatar puts the note away instead of opening the menu over
  // it, and closing never clears the words: only a sent message does.
  assert.match(read("webapp/src/features/map/SearchSection.tsx"), /if \(ctx\.feedbackOpen\) ctx\.closeFeedback\(\);\s+else setMenuOpen/);
  assert.doesNotMatch(note, /if \(open\) return;\s+setKind\(null\)/);
  assert.match(note, /if \(!sent\) return;\s+setKind\(null\);\s+setMessage\(""\);/);
});

test("the note hangs on the avatar or the rail item, and the thanks comes out of it", () => {
  assert.match(read("webapp/src/features/map/SearchSection.tsx"), /data-feedback-anchor="below"/);
  assert.match(read("webapp/src/features/shell/NavRail.tsx"), /item\.key === "feedback" \? "beside"/);
  // The web thanks in place of the toast; the app keeps its toast.
  assert.match(read("webapp/src/features/map/controller/useTrustPanelsWeb.ts"), /thanks: showFeedbackThanks/);
  assert.match(read("src/features/moderation/useFeedbackForm.ts"), /if \(input\.thanks\) input\.thanks\(\);\s+else input\.setSnack/);
  const thanks = read("webapp/src/features/moderation/FeedbackThanks.tsx");
  assert.match(thanks, /role="status"/);
  assert.match(thanks, /prefers-reduced-motion: reduce/);
  // The map's own buttons stay while the note is open.
  assert.doesNotMatch(read("webapp/src/features/map/MapStatusSection.tsx"), /feedbackOpen/);
});

test("the note's copy is short and has no exclamation mark", () => {
  for (const language of ["pl", "en"]) {
    const copy = SUPPORT_COPY[language];
    for (const key of ["feedbackTo", "feedbackPrompt", "feedbackSent"]) {
      assert.ok(copy[key].length <= 36, `${language}.${key}`);
      assert.doesNotMatch(copy[key], /[!\u2013\u2014]/);
    }
  }
});
