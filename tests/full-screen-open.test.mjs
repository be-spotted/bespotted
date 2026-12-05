import assert from "node:assert/strict";
import test from "node:test";

import { isFullScreenOpen } from "../src/features/map/navigation/fullScreenOpen.ts";

const closed = {
  authPromptOpen: false,
  composer: false,
  legalGateOpen: false,
  legalOpen: false,
  notificationsOpen: false,
  onboardingOpen: false,
  profileOpen: false,
  replying: false,
  selected: false,
  settingsOpen: false,
};

test("the map is uncovered only when every full-screen panel is closed", () => {
  assert.equal(isFullScreenOpen(closed), false);
  for (const panel of Object.keys(closed)) {
    assert.equal(isFullScreenOpen({ ...closed, [panel]: true }), true, panel);
  }
});
