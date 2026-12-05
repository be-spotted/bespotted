import assert from "node:assert/strict";
import test from "node:test";

import { redactPostHogEvent } from "../src/lib/posthogPrivacy.ts";

test("exception telemetry removes messages, source context, variables and URL secrets", () => {
  const event = redactPostHogEvent({
    event: "$exception",
    properties: {
      token: "public-ingest-key",
      $exception_steps: [{ message: "private breadcrumb" }],
      $exception_list: [{
        type: "TypeError",
        value: "Failed for ala@example.test and private post text",
        mechanism: { handled: false, type: "onuncaughtexception" },
        stacktrace: {
          type: "raw",
          frames: [{
            filename: "https://app.example/bundle.js?token=secret",
            abs_path: "/private/build/path",
            function: "renderSpot",
            lineno: 42,
            colno: 7,
            context_line: "const caption = userInput",
            vars: { caption: "private post text" },
          }],
        },
      }],
    },
  });

  const serialized = JSON.stringify(event);
  assert.doesNotMatch(serialized, /ala@example|private post|private breadcrumb|context_line|vars|abs_path|token=secret/);
  assert.match(serialized, /TypeError \(details redacted\)/);
  assert.match(serialized, /bundle\.js/);
  assert.match(serialized, /renderSpot/);
  assert.equal(event.properties.token, "public-ingest-key");
});

test("reviewed product analytics events are not modified by exception redaction", () => {
  const event = {
    event: "feedback_submitted",
    properties: { message_length: 21, source: "map_flag" },
  };
  assert.equal(redactPostHogEvent(event), event);
});

test("SDK fingerprinting properties are removed from every event", () => {
  const event = redactPostHogEvent({
    event: "app_session_summary",
    properties: {
      $app_version: "1.0.0",
      $device_manufacturer: "Example",
      $device_model: "secret-model",
      $device_name: "Example Phone",
      $locale: "pl-PL",
      $screen_height: 900,
      $screen_width: 400,
      $session_id: "anonymous-session",
      $timezone: "Europe/Warsaw",
      active_duration_seconds: 20,
    },
  });

  assert.deepEqual(event.properties, {
    $app_version: "1.0.0",
    $session_id: "anonymous-session",
    active_duration_seconds: 20,
  });
});
