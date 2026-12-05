import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

const ROOT = new URL("../", import.meta.url);
const OLD_ADDRESS = ["old-contact", "example.com"].join("@");

// Internal ops notes where the private address names the owner of a store
// account, not the public contact.
const ALLOWED = new Set([
  "docs/store/APP_PRIVACY_WORKSHEET.md",
  "docs/store/DATA_SAFETY_WORKSHEET.md",
  "docs/store/PLAY_CONSOLE_SUBMISSION.md",
]);

test("only internal ops notes name the old private address", () => {
  let found = "";
  try {
    found = execFileSync("git", ["grep", "-l", "-F", OLD_ADDRESS], { cwd: ROOT, encoding: "utf8" });
  } catch (error) {
    if (error.status !== 1) throw error;
  }
  // backend/ is checked by its own test (backend_texts_use_the_public_contact_address).
  const files = found
    .split("\n")
    .filter((file) => file && !file.startsWith("backend/") && !ALLOWED.has(file));
  assert.deepEqual(files, []);
});

test("the shared constant is the public contact address", () => {
  const constants = readFileSync(new URL("src/lib/configConstants.ts", ROOT), "utf8");
  assert.match(constants, /export const CONTACT_EMAIL = "kontakt@be-spotted\.org";/);
});
