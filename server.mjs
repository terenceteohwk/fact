// Small static server plus /api/lead, for local testing or any Node host.
//   node server.mjs               serves ./dist (the built site) if it exists, otherwise ./public
//   node server.mjs --src         always serves ./public (unminified source)
//   node server.mjs --dev-data    serves SAMPLE data from test/dev-series.json (layout testing only)
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";
import lead from "./api/lead.js";
import { SECURITY, CACHE } from "./scripts/headers.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const useSrc = process.argv.includes("--src") || !existsSync(join(here, "dist", "index.html"));
const root = join(here, useSrc ? "public" : "dist");
const dev = process.argv.includes("--dev-data");
const port = Number(process.env.PORT || 8080);
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".png": "image/png", ".svg": "image/svg+xml", ".pdf": "application/pdf", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon",
};
const compressible = new Set([".html", ".js", ".css", ".json", ".svg", ".txt", ".xml", ".webmanifest"]);
const memo = new Map(); // compressed bytes for files the build did not precompress

async function body(file, ext, accept) {
  const raw = await readFile(file);
  if (!compressible.has(ext) || raw.length < 512) return { buf: raw };
  const enc = /\bbr\b/.test(accept) ? "br" : /\bgzip\b/.test(accept) ? "gzip" : null;
  if (!enc) return { buf: raw };
  const pre = `${file}.${enc === "br" ? "br" : "gz"}`;
  if (existsSync(pre)) return { buf: await readFile(pre), enc };
  const key = `${file}|${enc}|${raw.length}`;
  if (!memo.has(key)) memo.set(key, enc === "br" ? brotliCompressSync(raw) : gzipSync(raw));
  return { buf: memo.get(key), enc };
}

createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/lead") return lead(req, res);
  const path = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  try {
    let file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) throw new Error("outside");
    if (dev && path === "/data/series.json") file = join(here, "test", "dev-series.json");
    if ((await stat(file)).isDirectory()) throw new Error("directory");
    const ext = extname(file);
    const { buf, enc } = await body(file, ext, String(req.headers["accept-encoding"] || ""));
    const cache = dev || useSrc ? "no-cache" : CACHE.find(([re]) => re.test(path))[1];
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "Content-Length": buf.length, "Cache-Control": cache, Vary: "Accept-Encoding", ...(enc ? { "Content-Encoding": enc } : {}), ...SECURITY });
    res.end(req.method === "HEAD" ? undefined : buf);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY });
    res.end("Not found");
  }
}).listen(port, () => console.log(`http://localhost:${port}  serving ${useSrc ? "public (source)" : "dist (built)"}${dev ? "  with SAMPLE data" : ""}`));
