import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../webapp/public/sw-shell.js", import.meta.url), "utf8");
const ORIGIN = "https://app.be-spotted.org";
const HOUR = 60 * 60 * 1000;

// One release as the server has it: a document and the files it names.
function release(name, { kill = false, missing = [] } = {}) {
  const html = `<!doctype html><html><head>
<link rel="stylesheet" crossorigin href="/assets/index-${name}.css">
${kill ? '<meta name="bespotted-shell-cache" content="off">' : ""}
<meta name="bespotted-shell-assets" content="/assets/index-${name}.js /assets/sheet-${name}.js /assets/index-${name}.css">
<style>.boot-splash span { background: #fff url(/brand-mark.png) center; }</style>
<script src="/boot-theme.js"></script>
<script type="module" crossorigin src="/assets/index-${name}.js"></script>
</head><body><div id="root"></div></body></html>`;
  const files = {
    [`/assets/index-${name}.js`]: `console.log("${name}")`,
    [`/assets/sheet-${name}.js`]: `export const sheet = "${name}"`,
    [`/assets/index-${name}.css`]: "body{}",
    "/boot-theme.js": `/* ${name} */`,
    "/brand-mark.png": "png",
  };
  for (const file of missing) delete files[file];
  return { html, files };
}

function harness() {
  const stores = new Map();
  const server = { current: null, requests: [], offline: false, headers: {} };
  class FakeCache {
    constructor() {
      this.entries = new Map();
    }
    key(request) {
      return typeof request === "string" ? request : new URL(request.url).pathname;
    }
    async match(request) {
      const hit = this.entries.get(this.key(request));
      return hit ? hit.clone() : undefined;
    }
    async put(request, response) {
      this.entries.set(this.key(request), response.clone());
    }
  }
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new FakeCache());
      return stores.get(name);
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name) {
      return stores.delete(name);
    },
  };
  const fetch = async (input) => {
    const url = new URL(typeof input === "string" ? input : input.url, ORIGIN);
    server.requests.push(url.pathname);
    if (server.offline) throw new TypeError("Failed to fetch");
    const { html, files } = server.current;
    if (!/\.[a-z0-9]+$/i.test(url.pathname)) {
      return new Response(html, { headers: { "Content-Type": "text/html", ...server.headers } });
    }
    return url.pathname in files ? new Response(files[url.pathname]) : new Response("not found", { status: 404 });
  };
  const self = {};
  vm.runInNewContext(source, { self, caches, fetch, Headers, Response, URL, Set, Promise, JSON, Array });
  const shell = self.bespottedShell;
  const navigation = (path = "/") => ({ method: "GET", mode: "navigate", url: `${ORIGIN}${path}` });
  const file = (path) => ({ method: "GET", mode: "cors", url: `${ORIGIN}${path}` });
  // A page load: the document, then what it reads, and the background work.
  async function visit(now, path = "/") {
    const work = [];
    const response = await shell.serveNavigation(navigation(path), now, (promise) => work.push(promise));
    const html = await response.text();
    await Promise.all(work);
    return { html, entry: shell.entryOf(html), headers: response.headers };
  }
  return { shell, server, stores, visit, file };
}

test("a new release runs on the next load, and a cached shell works after its files are gone", async () => {
  const { shell, server, stores, visit, file } = harness();
  let now = 0;
  server.current = release("A");
  assert.equal((await visit(now)).entry, "/assets/index-A.js", "first visit comes from the network");
  assert.ok(stores.has("bespotted-release-/assets/index-A.js"), "release A is stored");

  // Release B is deployed and release A's files are removed from the server.
  server.current = release("B");
  now += HOUR;
  const second = await visit(now);
  assert.equal(second.entry, "/assets/index-A.js", "the visit right after the release starts from the stored shell");
  for (const path of ["/assets/index-A.js", "/assets/sheet-A.js", "/assets/index-A.css", "/boot-theme.js"]) {
    const answer = await shell.serveAppFile(file(path));
    assert.equal(answer.status, 200, `${path} still loads although the server dropped it`);
  }
  assert.equal(await (await shell.serveAppFile(file("/boot-theme.js"))).text(), "/* B */", "the newest release's copy wins");

  now += HOUR;
  assert.equal((await visit(now)).entry, "/assets/index-B.js", "the next load runs release B");

  server.current = release("C");
  now += HOUR;
  await visit(now);
  assert.deepEqual(
    [...stores.keys()].filter((name) => name.startsWith("bespotted-release-")).sort(),
    ["bespotted-release-/assets/index-B.js", "bespotted-release-/assets/index-C.js"],
    "the current and the previous release are kept, older ones dropped",
  );
  assert.equal((await visit(now + HOUR)).entry, "/assets/index-C.js");
});

test("a release whose files are not all there is not stored", async () => {
  const { server, stores, visit } = harness();
  server.current = release("A");
  await visit(0);
  server.current = release("B", { missing: ["/assets/sheet-B.js"] });
  await visit(HOUR);
  assert.equal(stores.has("bespotted-release-/assets/index-B.js"), false);
  assert.equal((await visit(2 * HOUR)).entry, "/assets/index-A.js", "release A keeps working");
});

test("a shell not confirmed for 12 hours is not used", async () => {
  const { server, visit } = harness();
  server.current = release("A");
  await visit(0);
  server.current = release("B");
  assert.equal((await visit(13 * HOUR)).entry, "/assets/index-B.js", "the network answers instead");
});

test("a shell older than 12 hours still starts the app when the network is down", async () => {
  const { server, visit } = harness();
  server.current = release("A");
  await visit(0);
  server.offline = true;
  assert.equal((await visit(13 * HOUR)).entry, "/assets/index-A.js");
});

test("the stored shell keeps the server's security headers", async () => {
  const { server, visit } = harness();
  const csp = "default-src 'self'; frame-ancestors 'none'";
  server.current = release("A");
  server.headers = { "Content-Security-Policy": csp, "X-Frame-Options": "DENY", "Content-Encoding": "br", "Content-Length": "10" };
  await visit(0);
  const cached = await visit(HOUR);
  assert.equal(cached.headers.get("content-security-policy"), csp);
  assert.equal(cached.headers.get("x-frame-options"), "DENY");
  assert.equal(cached.headers.get("content-encoding"), null, "the stored body is not compressed");
  assert.equal(cached.headers.get("content-length"), null);

  // A changed policy reaches the stored shell of the same release.
  server.headers = { "Content-Security-Policy": "default-src 'none'" };
  await visit(2 * HOUR);
  assert.equal((await visit(3 * HOUR)).headers.get("content-security-policy"), "default-src 'none'");
});

test("the kill switch drops every shell cache", async () => {
  const { server, stores, visit } = harness();
  server.current = release("A");
  await visit(0);
  server.current = release("K", { kill: true });
  await visit(HOUR);
  assert.deepEqual([...stores.keys()], []);
  assert.equal((await visit(2 * HOUR)).entry, "/assets/index-K.js", "the network answers from then on");
  assert.deepEqual([...stores.keys()], []);
});

test("only this origin's app files are handled, never the API or photos", () => {
  const { shell } = harness();
  const request = (url, mode = "cors", method = "GET") => ({ url, mode, method });
  assert.equal(shell.isAppFile(request("https://api.be-spotted.org/api/public/spots?limit=80"), ORIGIN), false);
  assert.equal(shell.isAppFile(request("https://api.be-spotted.org/uploads/a.jpg?expires=1&signature=x"), ORIGIN), false);
  assert.equal(shell.isAppFile(request(`${ORIGIN}/assets/index-A.js?v=1`), ORIGIN), false);
  assert.equal(shell.isAppFile(request(`${ORIGIN}/assets/index-A.js`, "cors", "POST"), ORIGIN), false);
  assert.equal(shell.isAppFile(request(`${ORIGIN}/assets/index-A.js`), ORIGIN), true);
  assert.equal(shell.isShellNavigation(request(`${ORIGIN}/spots/abc`, "navigate"), ORIGIN), true);
  assert.equal(shell.isShellNavigation(request(`${ORIGIN}/.well-known/assetlinks.json`, "navigate"), ORIGIN), false);
  assert.equal(shell.isShellNavigation(request("https://api.be-spotted.org/", "navigate"), ORIGIN), false);
});

test("a page that ran a newer release from the network moves the stored release forward", async () => {
  const { shell, server, visit } = harness();
  server.current = release("A");
  await visit(0);
  server.current = release("B");
  // The page got release B without the worker (a hard reload) and says so.
  assert.equal(await shell.noteRunning("/assets/index-B.js", HOUR), "stored");
  assert.equal((await visit(2 * HOUR)).entry, "/assets/index-B.js", "the next load never goes back to release A");
  assert.equal(await shell.noteRunning("/assets/index-B.js", 3 * HOUR), "same");
});

