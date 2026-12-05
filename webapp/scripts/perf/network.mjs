// Records the request waterfall of one page load from CDP Network events.
const header = (headers, name) => {
  const key = Object.keys(headers ?? {}).find((k) => k.toLowerCase() === name);
  return key ? String(headers[key]) : "";
};

export function recordNetwork(session) {
  const requests = new Map();
  let origin = null;
  const offs = [
    session.on("Network.requestWillBeSent", ({ requestId, request, timestamp, type, initiator, redirectResponse }) => {
      if (type === "Document" && !redirectResponse && origin === null) origin = timestamp;
      const earlier = requests.get(requestId);
      if (redirectResponse && earlier) {
        earlier.url = request.url;
        earlier.redirects = (earlier.redirects ?? 0) + 1;
        return;
      }
      requests.set(requestId, {
        url: request.url,
        method: request.method,
        type,
        priority: request.initialPriority,
        initiator: initiator?.url ?? initiator?.stack?.callFrames?.[0]?.url ?? initiator?.type ?? "",
        startS: timestamp,
      });
    }),
    session.on("Network.responseReceived", ({ requestId, response }) => {
      const entry = requests.get(requestId);
      if (!entry) return;
      const timing = response.timing;
      entry.status = response.status;
      entry.protocol = response.protocol;
      entry.fromCache = Boolean(response.fromDiskCache || response.fromMemoryCache || response.fromServiceWorker);
      entry.encoding = header(response.headers, "content-encoding");
      entry.cacheControl = header(response.headers, "cache-control");
      entry.serverTiming = header(response.headers, "server-timing");
      entry.cfCache = header(response.headers, "cf-cache-status");
      entry.etag = header(response.headers, "etag") ? "yes" : "";
      if (timing) {
        entry.ttfbMs = Math.round(timing.receiveHeadersEnd - Math.max(0, timing.sendStart));
        entry.headersS = timing.requestTime + timing.receiveHeadersEnd / 1000;
      }
    }),
    session.on("Network.loadingFinished", ({ requestId, timestamp, encodedDataLength }) => {
      const entry = requests.get(requestId);
      if (!entry) return;
      entry.endS = timestamp;
      entry.wireBytes = encodedDataLength;
    }),
    session.on("Network.loadingFailed", ({ requestId, timestamp, errorText }) => {
      const entry = requests.get(requestId);
      if (!entry) return;
      entry.endS = timestamp;
      entry.error = errorText;
    }),
  ];
  return {
    stop() {
      offs.forEach((off) => off());
      const t0 = origin ?? Math.min(...[...requests.values()].map((r) => r.startS));
      const ms = (s) => (s === undefined ? null : Math.round((s - t0) * 1000));
      return [...requests.values()]
        .map(({ startS, headersS, endS, ...rest }) => ({ ...rest, start: ms(startS), headers: ms(headersS), end: ms(endS) }))
        .sort((a, b) => a.start - b.start);
    },
  };
}

export function summarizeWaterfall(entries) {
  const sum = (list) => list.reduce((total, r) => total + (r.wireBytes ?? 0), 0);
  const script = entries.filter((r) => r.type === "Script");
  const appScript = script.filter((r) => /app\.be-spotted\.org\/assets\//.test(r.url));
  const api = entries.filter((r) => /api\.be-spotted\.org\/api\//.test(r.url));
  const firstApi = api.reduce((min, r) => Math.min(min, r.start), Infinity);
  const clerkJs = entries.find((r) => /clerk(\.headless)?\.browser\.js/.test(r.url));
  const clerkClient = entries.find((r) => /clerk\.be-spotted\.org\/v1\/client\?/.test(r.url));
  return {
    requests: entries.length,
    wireKb: Math.round(sum(entries) / 1024),
    scriptKb: Math.round(sum(script) / 1024),
    appScriptKb: Math.round(sum(appScript) / 1024),
    clerkJsStart: clerkJs?.start ?? null,
    clerkJsEnd: clerkJs?.end ?? null,
    clerkClientEnd: clerkClient?.end ?? null,
    firstApiStart: Number.isFinite(firstApi) ? firstApi : null,
    apiCalls: api.length,
  };
}
