import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const websiteRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const publicRoot = path.join(websiteRoot, "public");
const readPublic = (relativePath) =>
  readFileSync(path.join(publicRoot, relativePath), "utf8");
const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const pages = {
  privacy: readPublic("privacy/index.html"),
  terms: readPublic("terms/index.html"),
};
const expectedVersions = {
  privacy: /2026-11-06-beta\.5/,
  terms: /2026-11-06-beta\.3/,
};

for (const [name, html] of Object.entries(pages)) {
  assert.match(html, expectedVersions[name], `${name}: missing version`);
  assert.match(html, /Adam Pisarczyk/, `${name}: missing operator`);
  assert.match(html, /kontakt@be-spotted\.org/, `${name}: missing contact`);
  assert.match(html, /nie posiada NIP-u/, `${name}: NIP status is unclear`);
  assert.doesNotMatch(
    html,
    /\bTBD\b|\[(?:CONTROLLER|LEGAL|DPO|ADDRESS|EMAIL)[^\]]*\]/i,
    `${name}: contains a legal placeholder`,
  );
}

assert.match(pages.privacy, /nie\s+wyznaczył inspektora ochrony danych/);
assert.match(pages.privacy, /art\. 6 ust\. 1 lit\. [abcf] RODO/);
assert.match(pages.privacy, /PostHog EU/);
assert.match(pages.privacy, /nie wysyłamy do PostHog treści feedbacku/i);
assert.match(pages.privacy, /Retencja i usuwanie/);
assert.match(pages.privacy, /standardowych klauzulach umownych/);
assert.match(pages.privacy, /jako kopia poza domem, w Cloudflare R2/);
assert.match(pages.privacy, /Clerk i Google do logowania/);
assert.doesNotMatch(pages.privacy, /Clerk(?:\/|, )Apple/);
assert.match(pages.privacy, /OpenAI Ireland Ltd/);
assert.doesNotMatch(pages.privacy, /CSAM/i, "privacy: the image filter must not be described as a CSAM check");
assert.match(pages.privacy, /<h2>Wiadomości prywatne<\/h2>/);
assert.match(pages.privacy, /<h3>Private messages<\/h3>/);
assert.match(pages.privacy, /nie sprawdzamy ich automatycznie/);
assert.match(pages.terms, /<strong>Wiadomości prywatne\.<\/strong>/);
assert.match(pages.terms, /<strong>Private messages\.<\/strong>/);
assert.match(pages.terms, /Zabronione treści i zachowania/);
assert.match(pages.terms, /zgłosić wpis, odpowiedź lub profil/);
assert.match(pages.terms, /bezpłatna i nie zawiera zakupów ani subskrypcji/);
assert.match(pages.terms, /mobilna społeczność lokalna/);

const htmlFiles = [
  "index.html",
  "en/index.html",
  "privacy/index.html",
  "terms/index.html",
  "account-deletion/index.html",
  "child-safety/index.html",
  "support/index.html",
  "report/index.html",
  "404.html",
];

const reportPage = readPublic("report/index.html");
for (const required of [/\b112\b/, /dyzurnet\.pl\/formularz-zgloszeniowy/, /dobrej wierze/, /good\s+faith/]) {
  assert.match(reportPage, required, `report: missing ${required}`);
}
assert.match(readPublic("support/index.html"), /href="\/report\/"/);
assert.match(readPublic("child-safety/index.html"), /href="\/report\/"/);

const polishHomepage = readPublic("index.html");
const englishHomepage = readPublic("en/index.html");
assert.match(polishHomepage, /lang="pl"/);
assert.match(polishHomepage, /hreflang="en"/);
assert.match(polishHomepage, /class="homepage"/);
assert.doesNotMatch(polishHomepage, /concept-switcher\.js|concepts\.css/);
assert.match(englishHomepage, /lang="en"/);
assert.match(englishHomepage, /class="homepage"/);
assert.match(englishHomepage, /hreflang="pl"/);
assert.doesNotMatch(englishHomepage, /concept-switcher\.js|concepts\.css/);
assert.match(readPublic("theme.js"), /navigator\.languages/);
assert.match(polishHomepage, /brand-icon\.svg/);
assert.match(englishHomepage, /brand-icon\.svg/);
assert.match(readPublic("brand-icon.svg"), /viewBox="0 0 1280 1280"/);
for (const [name, homepage] of [
  ["Polish", polishHomepage],
  ["English", englishHomepage],
]) {
  assert.match(homepage, /href="https:\/\/app\.be-spotted\.org\/\?src=landing"/, `${name} homepage: missing tagged web app link`);
  assert.match(homepage, /property="og:image" content="https:\/\/app\.be-spotted\.org\/share-card\.png"/, `${name} homepage: missing share card`);
  assert.match(homepage, /name="twitter:card" content="summary_large_image"/, `${name} homepage: missing twitter card`);
  assert.doesNotMatch(homepage, /class="app-fab"|class="phone-screen"/, `${name} preview: hand-drawn mockup instead of real screenshot`);
  const posters = [...homepage.matchAll(/\/map\/(?:poster|still)[^"\s,]+/g)].map((match) => match[0]);
  assert.ok(posters.length > 0, `${name} homepage: no map poster`);
  for (const poster of posters) {
    assert.ok(existsSync(path.join(publicRoot, poster)), `${name} homepage: missing poster ${poster}`);
  }
  assert.match(homepage, /<source media="\(max-width: 700px\)"/, `${name} homepage: phones must get the phone poster`);
  assert.match(homepage, /data-theme-lock/, `${name} homepage: the map stage only exists in the dark theme`);
}

const mapScript = readPublic("assets/night-map-film.js");
const mapVersion = /const BASE = "(\/map\/[^"]+)"/.exec(mapScript)?.[1];
assert.ok(mapVersion, "night-map-film.js: missing map version");
assert.equal(
  `/map/${readdirSync(path.join(publicRoot, "map")).filter((entry) => /^v\d+$/.test(entry)).sort().at(-1)}`,
  mapVersion,
  "night-map-film.js: BASE must point at the newest map folder",
);
for (const file of ["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl-worker.mjs", "MAPLIBRE-LICENSE.txt", "style.json", "tiles/14"]) {
  assert.ok(existsSync(path.join(publicRoot, mapVersion, file)), `map: missing ${file}`);
}
assert.doesNotMatch(readPublic(`${mapVersion.slice(1)}/style.json`), /openfreemap\.org/, "map style must not call a third party");

// A stale stylesheet once met new HTML and stretched every screenshot, so the
// sizing rule and the revalidation headers are both part of the contract.
assert.match(readPublic("assets/site.css"), /^img \{[^}]*height: auto/m, "site.css: images must keep their aspect ratio");
const headers = readPublic("_headers");
assert.match(headers, /connect-src 'self'/, "_headers: the live map needs its own tiles");
assert.doesNotMatch(headers, /https?:/, "_headers: the site must not allow a third party");
assert.match(headers, /\/map\/\*\n  ! Cache-Control\n/, "_headers: /map files need one cache value, not two");
// Clean page URLs skip these rules and rely on the Cloudflare default, which is
// also max-age=0, must-revalidate. Check that one on the live site after a deploy.
for (const extension of ["css", "js"]) {
  assert.match(
    headers,
    new RegExp(`/\\*\\.${extension}\\n  Cache-Control: public, max-age=0, must-revalidate`),
    `_headers: ${extension} must revalidate on every view`,
  );
}

const homepageStructure = (html) =>
  [...html.matchAll(/<(?:header|main|section|footer|article)\b[^>]*class="([^"]+)"/g)]
    .map((match) => match[1])
    .join("\n");
assert.equal(
  homepageStructure(polishHomepage),
  homepageStructure(englishHomepage),
  "Homepage languages: structural classes differ",
);

const support = readPublic("support/index.html");
assert.match(support, /kontakt@be-spotted\.org/, "support: missing contact");
assert.match(support, /model urządzenia/, "support: missing issue guidance");
assert.match(support, /account-deletion/, "support: missing deletion route");

for (const htmlFile of htmlFiles) {
  const html = readPublic(htmlFile);
  assert.match(
    html,
    /<script src="\/theme\.js"><\/script>/,
    htmlFile + ": missing theme bootstrap",
  );

  for (const match of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    const href = match[1].split("#", 1)[0];
    if (!href) continue;
    const target = href.endsWith("/")
      ? path.join(publicRoot, href, "index.html")
      : path.join(publicRoot, href);
    assert.ok(existsSync(target), `${htmlFile}: broken internal link ${href}`);
  }

  for (const match of html.matchAll(/href="([^"]*#[^"]+)"/g)) {
    const [hrefPath, rawFragment] = match[1].split("#", 2);
    if (!rawFragment) continue;
    const targetHtmlFile = hrefPath === ""
      ? htmlFile
      : hrefPath === "/"
        ? "index.html"
        : hrefPath.startsWith("/") && hrefPath.endsWith("/")
          ? `${hrefPath.slice(1)}index.html`
          : null;
    if (!targetHtmlFile) continue;
    const targetHtml = readPublic(targetHtmlFile);
    const fragment = decodeURIComponent(rawFragment);
    assert.match(
      targetHtml,
      new RegExp(`\\bid="${escapeRegex(fragment)}"`),
      `${htmlFile}: missing fragment target ${match[1]}`,
    );
  }
}

console.log("Website pages: OK (legal content, theme and internal references).");
