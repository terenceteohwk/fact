// POST /api/lead  { firstName, email, company (honeypot), topMatch }
// Sends the lead straight to ActiveCampaign. Contact details never pass through Claude or any other service.
//
// Environment variables (set in your host, never in the page):
//   AC_API_URL   e.g. https://youraccount.api-us1.com
//   AC_API_KEY   ActiveCampaign API key
//   AC_LIST_ID   (optional) list to subscribe the contact to
//   AC_TAG_ID    (optional) numeric tag id to apply, e.g. the "FACT Explorer" tag
//   ALLOWED_ORIGIN (optional) only needed if the page and this endpoint are on different domains
//
// Works as a Vercel / Netlify-style function and with the bundled server.mjs.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 10_000) throw new Error("body too large");
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

// Light per-instance rate limit: 8 submissions per minute per address. It slows casual abuse. On serverless hosts each
// instance keeps its own count, so add a limit at your host or CDN as well if the page gets heavy traffic.
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60_000)) hits.delete(k);
  return recent.length > 8;
}

async function ac(path, body) {
  const base = process.env.AC_API_URL.replace(/\/+$/, "");
  const res = await fetch(`${base}/api/3${path}`, {
    method: "POST",
    headers: { "Api-Token": process.env.AC_API_KEY, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`ActiveCampaign ${path} responded ${res.status}`);
  return json;
}

export default async function handler(req, res) {
  const origin = process.env.ALLOWED_ORIGIN;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  const send = (code, obj) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); };
  if (req.method === "OPTIONS") return send(204, {});
  if (req.method !== "POST") return send(405, { ok: false });
  if (!process.env.AC_API_URL || !process.env.AC_API_KEY) return send(500, { ok: false, error: "not configured" });
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
  if (limited(ip)) return send(429, { ok: false });

  let body;
  try { body = await readJson(req); } catch { return send(400, { ok: false }); }

  if (body.company) return send(200, { ok: true }); // honeypot: pretend success, store nothing
  const firstName = String(body.firstName || "").trim().slice(0, 80);
  const email = String(body.email || "").trim().toLowerCase().slice(0, 254);
  if (!firstName || !EMAIL_RE.test(email)) return send(400, { ok: false, error: "invalid" });

  try {
    const sync = await ac("/contact/sync", { contact: { email, firstName } });
    const contactId = sync?.contact?.id;
    if (!contactId) throw new Error("no contact id");
    // The contact is saved at this point. A list or tag hiccup (for example the tag already exists on this contact)
    // is logged but must not stop the visitor from unlocking.
    if (process.env.AC_LIST_ID) await ac("/contactLists", { contactList: { list: Number(process.env.AC_LIST_ID), contact: Number(contactId), status: 1 } }).catch((e) => console.error("lead list:", e.message));
    if (process.env.AC_TAG_ID) await ac("/contactTags", { contactTag: { contact: Number(contactId), tag: Number(process.env.AC_TAG_ID) } }).catch((e) => console.error("lead tag:", e.message));
    return send(200, { ok: true });
  } catch (e) {
    console.error("lead error:", e.message); // message never includes the email address
    return send(502, { ok: false });
  }
}
