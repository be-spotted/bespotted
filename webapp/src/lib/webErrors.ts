// Unhandled errors as PostHog `$exception` events. Only the error type and
// the code locations leave the device: messages may hold personal text, so
// the shared redaction (posthogPrivacy.ts) replaces them, as in the app.

export type ExceptionMechanism = "onerror" | "onunhandledrejection" | "react";

type Frame = {
  platform: "web:javascript";
  filename: string;
  function: string;
  lineno: number;
  colno: number;
  in_app: boolean;
};

const MAX_FRAMES = 30;
const CHROME_FRAME = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/;
const GECKO_FRAME = /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/;

function parseFrames(stack: string): Frame[] {
  const frames: Frame[] = [];
  for (const line of stack.split("\n")) {
    const match = CHROME_FRAME.exec(line) ?? GECKO_FRAME.exec(line);
    if (!match) continue;
    const [, name, filename, lineno, colno] = match;
    frames.push({
      platform: "web:javascript",
      filename,
      function: name || "?",
      lineno: Number(lineno),
      colno: Number(colno),
      in_app: filename.startsWith(window.location.origin),
    });
    if (frames.length >= MAX_FRAMES) break;
  }
  return frames.reverse();
}

const describe = (value: unknown) => {
  try {
    return String(value).slice(0, 200);
  } catch {
    return typeof value;
  }
};

export function errorKey(error: unknown) {
  if (error instanceof Error) return `${error.name}:${error.message}`;
  return `${typeof error}:${describe(error)}`;
}

export function exceptionList(error: unknown, mechanism: ExceptionMechanism) {
  const isError = error instanceof Error;
  const type = isError ? error.name || "Error" : "Error";
  const frames = isError && typeof error.stack === "string" ? parseFrames(error.stack) : [];
  return [
    {
      type,
      value: isError ? error.message : describe(error),
      mechanism: { handled: false, synthetic: !isError, type: mechanism },
      ...(frames.length ? { stacktrace: { type: "raw", frames } } : {}),
    },
  ];
}

let sink: ((error: unknown, mechanism: ExceptionMechanism) => void) | null = null;

/** Errors React caught in a boundary; sent only while a consented client listens. */
export function reportWebError(error: unknown, mechanism: ExceptionMechanism) {
  sink?.(error, mechanism);
}

// Cross-origin scripts report only "Script error." with no error object;
// there is nothing to learn from those.
export function listenForWebErrors(
  capture: (error: unknown, mechanism: ExceptionMechanism) => void,
): () => void {
  const onError = (event: ErrorEvent) => {
    if (event.error != null) capture(event.error, "onerror");
  };
  const onRejection = (event: PromiseRejectionEvent) => capture(event.reason, "onunhandledrejection");
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  sink = capture;
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    if (sink === capture) sink = null;
  };
}
