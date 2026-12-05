type UnknownRecord = Record<string, unknown>;

const PRIVATE_SDK_PROPERTY_KEYS = [
  "$device_manufacturer",
  "$device_model",
  "$device_name",
  "$locale",
  "$screen_height",
  "$screen_width",
  "$timezone",
] as const;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const safeShortLabel = (value: unknown, fallback: string) =>
  typeof value === "string" && /^[A-Za-z0-9_.:$ -]{1,80}$/.test(value)
    ? value
    : fallback;

const safeFileLocation = (value: unknown) => {
  if (typeof value !== "string") return undefined;
  const withoutQuery = value.split(/[?#]/, 1)[0];
  if (!withoutQuery || withoutQuery.includes("@")) return undefined;
  return withoutQuery.slice(-240);
};

function redactFrame(value: unknown): UnknownRecord | null {
  if (!isRecord(value)) return null;
  const frame: UnknownRecord = {};
  const filename = safeFileLocation(value.filename);
  const module = safeFileLocation(value.module);
  if (filename) frame.filename = filename;
  if (module) frame.module = module;
  frame.function = safeShortLabel(value.function, "anonymous");
  for (const key of ["lineno", "colno"] as const) {
    if (typeof value[key] === "number" && Number.isFinite(value[key])) {
      frame[key] = value[key];
    }
  }
  if (typeof value.platform === "string") frame.platform = value.platform;
  if (typeof value.in_app === "boolean") frame.in_app = value.in_app;
  return frame;
}

function redactException(value: unknown): UnknownRecord | null {
  if (!isRecord(value)) return null;
  const type = safeShortLabel(value.type, "Error");
  const result: UnknownRecord = { type, value: `${type} (details redacted)` };
  if (isRecord(value.mechanism)) {
    result.mechanism = {
      handled: value.mechanism.handled === true,
      synthetic: value.mechanism.synthetic === true,
      type: safeShortLabel(value.mechanism.type, "generic"),
    };
  }
  if (isRecord(value.stacktrace) && Array.isArray(value.stacktrace.frames)) {
    result.stacktrace = {
      type: "raw",
      frames: value.stacktrace.frames.map(redactFrame).filter(Boolean),
    };
  }
  return result;
}

/** Removes SDK fingerprinting fields and error details before enqueueing. */
export function redactPostHogEvent<T>(event: T): T {
  if (!isRecord(event) || !isRecord(event.properties)) return event;
  const properties = { ...event.properties };
  let changed = false;
  for (const key of PRIVATE_SDK_PROPERTY_KEYS) {
    if (key in properties) {
      delete properties[key];
      changed = true;
    }
  }

  if (event.event !== "$exception") {
    return (changed ? { ...event, properties } : event) as T;
  }
  properties.$exception_list = Array.isArray(properties.$exception_list)
    ? properties.$exception_list.map(redactException).filter(Boolean)
    : [];
  delete properties.$exception_steps;
  return { ...event, properties } as T;
}
