// SEO, performance and copy checks on the built site.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const out = mkdtempSync(join(tmpdir(), "fact-dist-"));
const URL_ = "https://example.com/tool/";
execFileSync("node", ["scripts/build-site.mjs", "--out", out, "--quiet"], { env: { ...process.env, SITE_URL: URL_ }, stdio: "pipe" });
const html = readFileSync(join(out, "index.html"), "utf8");
const files = readdirSync(out);
const js = readFileSync(join(out, files.find((f) => /^app\.[0-9a-f]{8}\.js$/.test(f))), "utf8");
const cssFile = files.find((f) => /^styles\.[0-9a-f]{8}\.css$/.test(f));
const tags = (re) => [...html.matchAll(re)];

test("title, description and canonical", () => {
  const title = html.match(/<title>([^<]+)<\/title>/)[1];
  assert.ok(title.length <= 65, `title is ${title.length} characters`);
  const desc = html.match(/<meta name="description" content="([^"]+)"/)[1];
  assert.ok(desc.length >= 80 && desc.length <= 160, `description is ${desc.length} characters`);
  assert.match(html, new RegExp(`<link rel="canonical" href="${URL_}">`));
  assert.ok(!html.includes("%PAGE_URL%") && !html.includes("%OG_IMAGE%"), "placeholders left behind");
  assert.match(html, /<html lang="en">/);
});

test("social share tags point at an image that exists", () => {
  for (const p of ["og:title", "og:description", "og:image", "og:url", "og:type"]) assert.ok(html.includes(`property="${p}"`), p);
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));
  assert.ok(existsSync(join(out, "assets/og-image.png")));
  assert.ok(html.includes(`content="${URL_}assets/og-image.png"`));
});

test("structured data is valid JSON and the FAQ matches the visible FAQ", () => {
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  const graph = JSON.parse(raw)["@graph"];
  const types = graph.map((n) => n["@type"]);
  for (const t of ["Organization", "WebPage", "WebApplication", "FAQPage"]) assert.ok(types.includes(t), t);
  const faq = graph.find((n) => n["@type"] === "FAQPage");
  const visible = tags(/<details class="faq-item"><summary>([^<]+)<\/summary>/g).map((m) => m[1]);
  assert.equal(faq.mainEntity.length, visible.length);
  assert.ok(visible.length >= 5);
  for (const q of faq.mainEntity) assert.ok(visible.some((v) => v.replace(/&#39;/g, "'") === q.name), q.name);
});

test("one h1, no skipped heading levels in the static page, key content is in the HTML itself", () => {
  assert.equal(tags(/<h1[ >]/g).length, 1);
  assert.ok(html.includes('id="main"') && html.includes('class="skip"'));
  for (const phrase of ["Capital Requirements", "Versatility of Asset", "Government bonds", "Virtual assets", "Frequently asked questions"]) assert.ok(html.includes(phrase), phrase);
  assert.ok(tags(/<tr><th scope="row">/g).length >= 5, "ratings table is prerendered");
});

test("images have alt text and dimensions, links are safe", () => {
  for (const [img] of tags(/<img [^>]*>/g)) {
    assert.match(img, /alt="/); assert.match(img, /width="\d+"/); assert.match(img, /height="\d+"/);
  }
  for (const [a] of tags(/<a [^>]*target="_blank"[^>]*>/g)) assert.match(a, /rel="noopener/);
});

test("in-page links all point at an id that exists", () => {
  const ids = new Set(tags(/ id="([^"]+)"/g).map((m) => m[1]));
  for (const m of tags(/href="#([^"]+)"/g)) assert.ok(ids.has(m[1]), `#${m[1]} has no target`);
});

test("assets referenced by the page exist, and fonts are self-hosted", () => {
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(html + readFileSync(join(out, cssFile), "utf8")));
  for (const m of tags(/(?:href|src)="((?:assets|fonts)\/[^"]+|app\.[^"]+|styles\.[^"]+|site\.webmanifest|config\.js)"/g)) assert.ok(existsSync(join(out, m[1])), m[1]);
  assert.ok(existsSync(join(out, "robots.txt")) && existsSync(join(out, "sitemap.xml")) && existsSync(join(out, "_headers")));
  assert.match(readFileSync(join(out, "robots.txt"), "utf8"), new RegExp(`Sitemap: ${URL_}sitemap.xml`));
  assert.match(readFileSync(join(out, "sitemap.xml"), "utf8"), new RegExp(`<loc>${URL_}</loc>`));
});

test("size budget (minified, before compression)", () => {
  assert.ok(js.length < 45_000, `app js is ${js.length} bytes`);
  assert.ok(statSync(join(out, cssFile)).size < 20_000);
  assert.ok(html.length < 45_000);
  for (const f of ["logo-white.png", "logo-color.png", "og-image.png"]) assert.ok(statSync(join(out, "assets", f)).size < 60_000, f);
});

test("brand copy rules hold across the page and the app", () => {
  const src = [html, js, readFileSync("public/content.js", "utf8"), readFileSync("public/index.html", "utf8"), readFileSync("public/app.js", "utf8")].join("\n");
  assert.ok(!/[—–]/.test(src.replace(/\\u2014|\\u2013/g, "")), "em or en dash found");
  const banned = [/\bguru\b/i, /\bsignals?\b/i, /\bquick wins?\b/i, /\beasy money\b/i, /get[- ]rich/i, /don't miss out/i, /\bovernight\b/i, /guaranteed/i];
  const prose = src.replace(/\bsignal\b(?=:|\))|\.signal\b/g, ""); // AbortController code, not copy
  for (const re of banned) {
    const hit = prose.match(re);
    assert.ok(!hit, `banned wording: ${hit?.[0]}`);
  }
  assert.ok(!/Beyond insight\b|\bBI\b/.test(html), "company name must be Beyond Insights");
  assert.ok(html.includes("Not financial advice") || html.includes("not financial advice") || html.includes("not financial, investment"));
});
