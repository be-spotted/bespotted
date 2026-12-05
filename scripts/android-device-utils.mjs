export function parseAdbDevices(output) {
  return output
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [serial, state, ...properties] = line.split(/\s+/);
      const model = properties
        .find((property) => property.startsWith("model:"))
        ?.slice("model:".length);
      return { model: model?.replaceAll("_", " ") ?? "unknown", serial, state };
    });
}

export function selectAdbDevice(devices, requestedSerial) {
  const connected = devices.filter((device) => device.state === "device");
  if (requestedSerial) {
    const selected = connected.find((device) => device.serial === requestedSerial);
    if (!selected) throw new Error(`Urządzenie ${requestedSerial} nie jest dostępne przez ADB.`);
    return selected;
  }
  if (connected.length !== 1) {
    throw new Error(
      connected.length
        ? "Podłączono kilka urządzeń. Ustaw ANDROID_SERIAL albo podaj --serial."
        : "Brak autoryzowanego urządzenia ADB.",
    );
  }
  return connected[0];
}

export function parsePackageUids(output) {
  const values = output.match(/\buid:([\d,]+)/)?.[1];
  return values ? values.split(",").filter(Boolean) : [];
}

export function fatalLogLines(output, appUids = []) {
  const appFatalPatterns = [
    /FATAL EXCEPTION/i,
    /Fatal signal/i,
    /ReactNativeJS.*(?:Unhandled|Invariant Violation|TypeError|ReferenceError)/i,
  ];
  const packageFatalPatterns = [
    /ANR in app\.bespotted\.mobile/i,
    /AndroidRuntime.*Process:\s*app\.bespotted\.mobile/i,
  ];
  const allowedUids = new Set(appUids.map(String));
  return output
    .split(/\r?\n/)
    .filter((line) => {
      if (packageFatalPatterns.some((pattern) => pattern.test(line))) return true;
      if (!appFatalPatterns.some((pattern) => pattern.test(line))) return false;
      if (!allowedUids.size) return true;
      const lineUid = line.match(
        /^\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d+\s+(\d+)\s+/,
      )?.[1];
      return lineUid !== undefined && allowedUids.has(lineUid);
    });
}

export function hasAppErrorBoundary(output) {
  return ["Bespotted napotkał błąd", "Bespotted encountered an error"].some(
    (title) => output.includes(title),
  );
}

export function parseAmStart(output) {
  const status = output.match(/^Status:\s*(.+)$/m)?.[1]?.trim() ?? "unknown";
  const totalTime = Number(output.match(/^TotalTime:\s*(\d+)$/m)?.[1]);
  return { status, totalTime: Number.isFinite(totalTime) ? totalTime : null };
}

export function parseGfxInfo(output) {
  const number = (pattern) => {
    const value = Number(output.match(pattern)?.[1]);
    return Number.isFinite(value) ? value : null;
  };
  const jankyMatch = output.match(/Janky frames:\s*(\d+)\s*\(([\d.]+)%\)/i);
  const jankyFrames = Number(jankyMatch?.[1]);
  const jankyPercent = Number(jankyMatch?.[2]);
  return {
    totalFrames: number(/Total frames rendered:\s*(\d+)/i),
    jankyFrames: Number.isFinite(jankyFrames) ? jankyFrames : null,
    jankyPercent: Number.isFinite(jankyPercent) ? jankyPercent : null,
    p50Ms: number(/^50th percentile:\s*(\d+)ms/im),
    p90Ms: number(/^90th percentile:\s*(\d+)ms/im),
    p99Ms: number(/^99th percentile:\s*(\d+)ms/im),
    slowUiThread: number(/Number Slow UI thread:\s*(\d+)/i),
    slowDrawCommands: number(/Number Slow issue draw commands:\s*(\d+)/i),
    slowBitmapUploads: number(/Number Slow bitmap uploads:\s*(\d+)/i),
  };
}

// uiautomator prints bounds as [left,top][right,bottom] in screen pixels. A
// container can carry the same label as a control inside it (the feed sheet
// and its first feed name), so the smallest match is the control.
export function hierarchyNodeBounds(output, labels) {
  let smallest = null;
  for (const node of output.match(/<node\b[^>]*>/g) ?? []) {
    const description = node.match(/\bcontent-desc="([^"]*)"/)?.[1];
    const text = node.match(/\btext="([^"]*)"/)?.[1];
    if (!labels.includes(description) && !labels.includes(text)) continue;
    const bounds = node.match(/\bbounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (!bounds) continue;
    const [left, top, right, bottom] = bounds.slice(1).map(Number);
    const area = (right - left) * (bottom - top);
    if (!smallest || area < smallest.area) smallest = { area, left, top, right, bottom };
  }
  if (!smallest) return null;
  const { left, top, right, bottom } = smallest;
  return { left, top, right, bottom };
}

export function parseWindowSize(output) {
  const match =
    output.match(/Override size:\s*(\d+)x(\d+)/) ??
    output.match(/Physical size:\s*(\d+)x(\d+)/);
  return match ? { width: Number(match[1]), height: Number(match[2]) } : null;
}

export function parsePackageStorage(output, packageName) {
  const jsonArray = (label) => {
    const raw = output.match(new RegExp(`^${label}: (\\[.*\\])$`, "m"))?.[1];
    return raw ? JSON.parse(raw) : [];
  };
  const names = jsonArray("Package Names");
  const index = names.indexOf(packageName);
  if (index < 0) return null;
  const appSizes = jsonArray("App Sizes");
  const dataSizes = jsonArray("App Data Sizes");
  const cacheSizes = jsonArray("Cache Sizes");
  return {
    appBytes: appSizes[index] ?? null,
    cacheBytes: cacheSizes[index] ?? null,
    dataBytes: dataSizes[index] ?? null,
  };
}

export function parsePackagePaths(output) {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith("package:"))
    .map((line) => line.slice("package:".length))
    .filter(Boolean);
}

export function parseRunAsStorage(output, appBytes = null) {
  let cacheKiB = 0;
  let dataKiB = 0;
  for (const line of output.split(/\r?\n/)) {
    const match = line.trim().match(/^(\d+)\s+(.+)$/);
    if (!match) continue;
    const sizeKiB = Number(match[1]);
    const path = match[2].replace(/\/$/, "").split("/").at(-1);
    if (!Number.isFinite(sizeKiB)) continue;
    if (path === "cache" || path === "code_cache") cacheKiB += sizeKiB;
    else dataKiB += sizeKiB;
  }
  return {
    appBytes,
    cacheBytes: cacheKiB * 1024,
    dataBytes: dataKiB * 1024,
  };
}

export function parseMemoryInfo(output) {
  const match = output.match(
    /TOTAL PSS:\s*(\d+).*TOTAL RSS:\s*(\d+).*TOTAL SWAP(?: PSS|\s*\(KB\)):\s*(\d+)/,
  );
  if (!match) return null;
  return {
    pssKiB: Number(match[1]),
    rssKiB: Number(match[2]),
    swapKiB: Number(match[3]),
    swapMetric: output.includes("TOTAL SWAP PSS:") ? "pss" : "total",
  };
}

// src/i18n/shellCopy.ts: the feed switcher sits on the map screen and above
// the list, so it marks both states of the home screen.
const FEED_MARKERS = ["Które wpisy pokazać", "Which posts to show"];
// src/i18n/analyticsConsentCopy.ts: the consent card covers the feed.
const BLOCKING_MARKERS = ["Zezwolić na analitykę?", "Allow analytics?"];
export const SHOW_LIST_LABELS = ["Pokaż listę wpisów", "Show the list of posts"];
// src/i18n/copyHubs.ts: the first feed name.
export const NEARBY_LABELS = ["Okolica", "Nearby"];
const EMPTY_AREA_MARKERS = ["Brak wpisów w tym obszarze.", "No posts in this area."];

export function hasEmptyFeedArea(output) {
  return EMPTY_AREA_MARKERS.some((marker) => output.includes(marker));
}

export function hasOpenFeedHierarchy(output) {
  return (
    FEED_MARKERS.some((marker) => output.includes(marker)) &&
    !BLOCKING_MARKERS.some((marker) => output.includes(marker))
  );
}
