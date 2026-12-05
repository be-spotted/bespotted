// Nothing leaves the machine: every request the page makes stops here. The
// local build passes, a route answers with a stand-in, the rest is refused
// and recorded, and a recorded request fails the run.
const CORS = [
  { name: "Access-Control-Allow-Origin", value: "*" },
  { name: "Access-Control-Allow-Headers", value: "*" },
  { name: "Access-Control-Allow-Methods", value: "GET, POST, PUT, PATCH, DELETE, OPTIONS" },
];

const encode = (body) => Buffer.from(body, "utf8").toString("base64");

export const json = (status, value) => ({ status, type: "application/json", body: JSON.stringify(value) });
export const script = (body) => ({ status: 200, type: "text/javascript", body });
export const REFUSE = Symbol("refuse");

/**
 * `routes` is a list of `{ host, answer(request, url) }`. An answer is a
 * response from `json` or `script`, or REFUSE for a request that must not
 * happen. Hosts without a route are refused too.
 */
export async function guardNetwork(session, { origin, routes }) {
  const local = new URL(origin).host;
  const refused = [];
  session.on("Fetch.requestPaused", ({ requestId, request }) => {
    const url = new URL(request.url);
    const send = (method, params) => void session.send(method, { requestId, ...params }).catch(() => {});
    if (url.host === local || !/^https?:$/.test(url.protocol)) {
      send("Fetch.continueRequest");
      return;
    }
    const line = `${request.method} ${url.origin}${url.pathname}`;
    const route = routes.find((candidate) => candidate.host === url.host);
    if (route && request.method === "OPTIONS") {
      send("Fetch.fulfillRequest", { responseCode: 204, responseHeaders: CORS });
      return;
    }
    const answer = route ? route.answer(request, url) : REFUSE;
    if (answer === REFUSE) {
      refused.push(line);
      send("Fetch.failRequest", { errorReason: "BlockedByClient" });
      return;
    }
    send("Fetch.fulfillRequest", {
      responseCode: answer.status,
      responseHeaders: [...CORS, { name: "Content-Type", value: answer.type }],
      body: encode(answer.body),
    });
  });
  await session.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  return { refused };
}
