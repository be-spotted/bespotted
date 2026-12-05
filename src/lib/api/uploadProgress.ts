export type UploadProgress = (sent: number, total: number) => void;

const responseHeaders = (raw: string) => {
  const headers = new Headers();
  for (const line of raw.trim().split(/[\r\n]+/)) {
    const at = line.indexOf(":");
    if (at > 0) headers.append(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return headers;
};

// fetch cannot report how much of a body went out, so a request that wants
// that goes through XMLHttpRequest with fetch's contract: a Response for any
// answer, a TypeError when nothing came back, an AbortError on its signal.
export const fetchWithUploadProgress =
  (onProgress: UploadProgress): typeof fetch =>
  (input, init = {}) =>
    new Promise<Response>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(init.method ?? "GET", input instanceof Request ? input.url : String(input));
      const headers = new Headers(init.headers);
      headers.forEach((value, name) => xhr.setRequestHeader(name, value));
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(event.loaded, event.total);
      };
      xhr.onload = () => {
        const status = xhr.status;
        resolve(
          new Response(status === 204 || status === 205 ? null : xhr.responseText, {
            status,
            statusText: xhr.statusText,
            headers: responseHeaders(xhr.getAllResponseHeaders()),
          }),
        );
      };
      xhr.onerror = () => reject(new TypeError("Network request failed"));
      const signal = init.signal;
      if (signal) {
        const abort = () => {
          xhr.abort();
          reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
        };
        if (signal.aborted) return abort();
        signal.addEventListener("abort", abort, { once: true });
      }
      xhr.send((init.body ?? null) as Parameters<XMLHttpRequest["send"]>[0]);
    });
