#!/usr/bin/env node

import http from "node:http";

const host = "127.0.0.1";
const port = Number.parseInt(process.env.FAKE_POLISH_GUARD_PORT || "19090", 10);
const blockPhrase = (process.env.FAKE_POLISH_GUARD_BLOCK_PHRASE || "qa-block")
  .trim()
  .toLocaleLowerCase("pl");
const labels = ["hate", "vulgar", "sex", "crime", "self-harm"];

const server = http.createServer((request, response) => {
  if (request.method === "GET" && request.url === "/health") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end('{"status":"ok"}');
    return;
  }
  if (request.method !== "POST" || request.url !== "/predict") {
    response.writeHead(404).end();
    return;
  }

  let body = "";
  request.setEncoding("utf8");
  request.on("data", (chunk) => {
    body += chunk;
    if (body.length > 16_384) request.destroy();
  });
  request.on("end", () => {
    try {
      const payload = JSON.parse(body);
      if (
        typeof payload.inputs !== "string" ||
        payload.raw_scores !== true ||
        payload.truncate !== true
      ) {
        response.writeHead(400).end();
        return;
      }
      const blocked = payload.inputs.toLocaleLowerCase("pl").includes(blockPhrase);
      const predictions = labels.map((label, index) => ({
        label,
        score: blocked && index === 0 ? 5 : -5,
      }));
      response.writeHead(200, {
        "cache-control": "no-store",
        "content-type": "application/json",
      });
      response.end(JSON.stringify(predictions));
    } catch {
      response.writeHead(400).end();
    }
  });
});

server.listen(port, host, () => {
  console.log(`Test-only Polish guard listening on http://${host}:${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
