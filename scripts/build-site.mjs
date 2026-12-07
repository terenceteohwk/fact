// Builds the deployable site into ./dist: minified and hashed CSS/JS, SEO content written into the HTML,
// structured data, sitemap, robots, manifest, host header files, and pre-compressed copies.
//   SITE_URL=https://www.example.com/resource/fact/ node scripts/build-site.mjs [--out dist] [--php]
//   --php  also copies the PHP lead form (php/lead.php) and points the page at it, for standard PHP web hosting
import { build, transform } from "esbuild";
import { createHash } from "node:crypto";
import { mkdir, rm, readFile, writeFile, cp, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";
import { learnGridHTML, learnTableHTML, classesHTML, faqHTML, FAQ } from "../public/content.js";
import { SECURITY, CACHE } from "./headers.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = join(root, "public");
const outArg = process.argv.indexOf("--out");
const out = outArg > -1 ? process.argv[outArg + 1] : join(root, "dist");
const DEFAULT_URL = "https://www.beyondinsights.net/resource/fact/";
let pageUrl = process.env.SITE_URL || DEFAULT_URL;
if (!pageUrl.endsWith("/")) pageUrl += "/";
if (!process.env.SITE_URL && !process.argv.includes("--quiet")) {
  console.warn(`WARNING: SITE_URL is not set. Using the placeholder ${DEFAULT_URL}\n         Set SITE_URL to the final public address of this page before you publish, or the canonical link, sitemap and share image will point to the wrong place.`);
}
const origin = new URL(pageUrl).origin;
const php = process.argv.includes("--php");
const hash = (buf) => createHash("sha1").update(buf).digest("hex").slice(0, 8);
const today = new Date().toISOString().slice(0, 10);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

// ---- JS and CSS
const js = await build({ entryPoints: [join(pub, "app.js")], bundle: true, minify: true, format: "esm", target: "es2020", write: false, legalComments: "none" });
const jsName = `app.${hash(js.outputFiles[0].contents)}.js`;
await writeFile(join(out, jsName), js.outputFiles[0].contents);
const cssSrc = await readFile(join(pub, "styles.css"), "utf8");
const css = (await transform(cssSrc, { loader: "css", minify: true, target: "es2020" })).code;
const cssName = `styles.${hash(css)}.css`;
await writeFile(join(out, cssName), css);

// ---- HTML
let html = await readFile(join(pub, "index.html"), "utf8");
const set = (marker, value) => {
  if (!html.includes(marker)) throw new Error(`index.html is missing ${marker}`);
  html = html.replace(marker, () => value);
};
set("<!--@learn-grid-->", learnGridHTML());
set("<!--@learn-table-->", learnTableHTML());
set("<!--@classes-->", classesHTML());
set("<!--@faq-->", faqHTML());

const title = "Which Asset Class Is Suitable for You?";
const desc = html.match(/<meta name="description" content="([^"]+)"/)[1];
const graph = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", "@id": `${origin}/#org`, name: "Beyond Insights", url: "https://www.beyondinsights.net",
      slogan: "Bringing out the best in you and your financial future", foundingDate: "2008",
      founder: { "@type": "Person", name: "Kathlyn Toh" }, logo: `${pageUrl}assets/icon-512.png` },
    { "@type": "WebPage", "@id": `${pageUrl}#page`, url: pageUrl, name: title, description: desc, inLanguage: "en",
      dateModified: today, isPartOf: { "@id": `${origin}/#org` }, primaryImageOfPage: { "@type": "ImageObject", url: `${pageUrl}assets/og-image.png`, width: 1200, height: 630 } },
    { "@type": "WebApplication", "@id": `${pageUrl}#app`, name: "Financial Asset Comparison Toolkit", url: pageUrl, description: desc,
      applicationCategory: "EducationalApplication", operatingSystem: "Any", browserRequirements: "Requires JavaScript", isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, publisher: { "@id": `${origin}/#org` }, inLanguage: "en" },
    { "@type": "FAQPage", "@id": `${pageUrl}#faq`, mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
  ],
};
set("<!--@ld-json-->", `<script type="application/ld+json">${JSON.stringify(graph).replace(/</g, "\\u003c")}</script>`);
html = html.replaceAll("%PAGE_URL%", pageUrl).replaceAll("%OG_IMAGE%", `${pageUrl}assets/og-image.png`);
set('<link rel="stylesheet" href="styles.css">', `<link rel="stylesheet" href="${cssName}">`);
set('<link rel="preload" href="data/series.json"', `<link rel="modulepreload" href="${jsName}">\n<link rel="preload" href="data/series.json"`);
set('<script type="module" src="app.js"></script>', `<script type="module" src="${jsName}"></script>`);

// Conservative minify: drop comments, turn newline runs into one space (same meaning in HTML), leave scripts alone.
const keep = [];
html = html.replace(/<script[\s\S]*?<\/script>/g, (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000`; });
html = html.replace(/<!--[\s\S]*?-->/g, "").replace(/\s*\n\s*/g, " ").replace(/>\s+</g, "> <").trim();
html = html.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[Number(i)]);
await writeFile(join(out, "index.html"), html);

// ---- Static files
await cp(join(pub, "assets"), join(out, "assets"), { recursive: true });
await cp(join(pub, "fonts"), join(out, "fonts"), { recursive: true });
if (php) {
  const cfg = (await readFile(join(pub, "config.js"), "utf8")).replace(/leadEndpoint: "[^"]*"/, `leadEndpoint: "${new URL("lead.php", pageUrl).pathname}"`);
  if (!cfg.includes("lead.php")) throw new Error("could not set leadEndpoint in config.js");
  await writeFile(join(out, "config.js"), cfg);
  await cp(join(root, "php", "lead.php"), join(out, "lead.php"));
  await cp(join(root, "php", "lead-config.sample.php"), join(out, "lead-config.sample.php"));
} else await cp(join(pub, "config.js"), join(out, "config.js"));
if (existsSync(join(pub, "data"))) await cp(join(pub, "data"), join(out, "data"), { recursive: true });
else console.warn("WARNING: public/data/series.json does not exist yet. Run npm run build-data before publishing.");

await writeFile(join(out, "site.webmanifest"), JSON.stringify({
  name: "Financial Asset Comparison Toolkit", short_name: "Asset Toolkit", start_url: ".", display: "browser",
  background_color: "#F5F8FC", theme_color: "#244884",
  icons: [{ src: "assets/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "assets/icon-512.png", sizes: "512x512", type: "image/png" }],
}));
await writeFile(join(out, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${pageUrl}sitemap.xml\n`);
await writeFile(join(out, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${pageUrl}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>1.0</priority></url>\n</urlset>\n`);

// Header files for common static hosts (Netlify and Cloudflare Pages read _headers; Apache reads .htaccess)
const sec = Object.entries(SECURITY);
const hdrBlock = (path, h) => `${path}\n${h.map(([k, v]) => `  ${k}: ${v}`).join("\n")}\n`;
const cacheLine = (re) => CACHE.find(([r]) => r.test(re))[1];
await writeFile(join(out, "_headers"),
  hdrBlock("/*", sec) + hdrBlock("/index.html", [["Cache-Control", "no-cache"]]) + hdrBlock("/config.js", [["Cache-Control", "no-cache"]]) +
  hdrBlock("/data/*", [["Cache-Control", "no-cache"]]) + hdrBlock("/fonts/*", [["Cache-Control", cacheLine("/fonts/x")]]) +
  hdrBlock("/assets/*", [["Cache-Control", cacheLine("/assets/x")]]) + hdrBlock("/app.*.js", [["Cache-Control", cacheLine("/app.12345678.js")]]) + hdrBlock("/styles.*.css", [["Cache-Control", cacheLine("/styles.12345678.css")]]));
await writeFile(join(out, ".htaccess"), `# Apache: compression, caching and security headers
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css application/javascript application/json image/svg+xml application/manifest+json
</IfModule>
${php ? `# Keep the ActiveCampaign settings file private
<FilesMatch "^lead-config(\\.sample)?\\.php$">
  Require all denied
</FilesMatch>
` : ""}<IfModule mod_headers.c>
${sec.map(([k, v]) => `  Header always set ${k} "${v}"`).join("\n")}
  <FilesMatch "\\.(js|css)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
  <FilesMatch "(index\\.html|config\\.js|series\\.json)$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>
`);

// ---- Pre-compressed copies (nginx gzip_static / brotli_static, and server.mjs)
const textExt = new Set([".html", ".js", ".css", ".json", ".svg", ".xml", ".txt", ".webmanifest"]);
async function walk(dir) {
  const rows = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) rows.push(...(await walk(p)));
    else rows.push(p);
  }
  return rows;
}
let rawTotal = 0, brTotal = 0;
const report = [];
for (const f of await walk(out)) {
  const buf = await readFile(f);
  rawTotal += buf.length;
  if (textExt.has(extname(f)) && buf.length > 512) {
    const br = brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
    await writeFile(`${f}.br`, br);
    await writeFile(`${f}.gz`, gzipSync(buf, { level: 9 }));
    brTotal += br.length;
    report.push([f.slice(out.length + 1), buf.length, br.length]);
  } else brTotal += buf.length;
}
console.log(`Built ${out}\n  page url: ${pageUrl}${php ? `\n  lead form: PHP at ${new URL("lead.php", pageUrl).pathname} (copy lead-config.sample.php to lead-config.php on the server and fill it in)` : ""}`);
for (const [n, a, b] of report.filter(([n]) => /^(index\.html|app\.|styles\.)/.test(n))) console.log(`  ${n.padEnd(22)} ${String(a).padStart(7)} B  ->  ${String(b).padStart(6)} B brotli`);
console.log(`  total ${(rawTotal / 1024).toFixed(0)} KB on disk, about ${(brTotal / 1024).toFixed(0)} KB transferred with brotli (data file included once it exists)`);
