// Runs php/lead.php under PHP's built-in server against a mock ActiveCampaign. Skipped when PHP is not installed.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, copyFileSync, writeFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const hasPhp = spawnSync("php", ["-v"]).status === 0;
test("php lead form", { skip: !hasPhp && "php is not installed" }, async (t) => {
  rmSync(join(tmpdir(), `fact-lead-${createHash("md5").update("127.0.0.1").digest("hex")}.json`), { force: true });
  const calls = [];
  let failList = false, failSync = false;
  const ac = createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      calls.push({ url: req.url, token: req.headers["api-token"], body: JSON.parse(b || "{}") });
      const bad = (req.url.includes("contact/sync") && failSync) || (req.url.includes("contactLists") && failList);
      res.writeHead(bad ? 422 : 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(req.url.includes("contact/sync") ? { contact: { id: "77" } } : {}));
    });
  });
  await new Promise((r) => ac.listen(0, "127.0.0.1", r));
  const dir = mkdtempSync(join(tmpdir(), "fact-php-"));
  copyFileSync("php/lead.php", join(dir, "lead.php"));
  writeFileSync(join(dir, "lead-config.php"), `<?php return ['AC_API_URL'=>'http://127.0.0.1:${ac.address().port}','AC_API_KEY'=>'secret-key','AC_LIST_ID'=>'3','AC_TAG_ID'=>'12'];`);
  const port = 18000 + Math.floor(Math.random() * 1000);
  const php = spawn("php", ["-S", `127.0.0.1:${port}`, "-t", dir], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 800));
  t.after(() => { php.kill(); ac.close(); });
  const post = (b, raw) => fetch(`http://127.0.0.1:${port}/lead.php`, { method: "POST", headers: { "Content-Type": "application/json" }, body: raw ?? JSON.stringify(b) });

  assert.equal((await fetch(`http://127.0.0.1:${port}/lead.php`)).status, 405, "GET is refused");
  assert.equal((await post({ firstName: "Ann", email: "nope" })).status, 400, "bad email");
  assert.equal((await post(null, "{not json")).status, 400, "bad json");
  calls.length = 0;
  const hp = await post({ firstName: "Bot", email: "bot@example.com", company: "x" });
  assert.equal(hp.status, 200); assert.equal(calls.length, 0, "honeypot stores nothing");

  const ok = await post({ firstName: "Ann", email: "Ann@Example.com" });
  assert.equal(ok.status, 200); assert.deepEqual(await ok.json(), { ok: true });
  assert.equal(calls.length, 3);
  assert.equal(calls[0].token, "secret-key");
  assert.equal(calls[0].url, "/api/3/contact/sync");
  assert.deepEqual(calls[0].body.contact, { email: "ann@example.com", firstName: "Ann" });
  assert.deepEqual(calls[1].body.contactList, { list: 3, contact: 77, status: 1 });
  assert.deepEqual(calls[2].body.contactTag, { contact: 77, tag: 12 });

  failList = true; calls.length = 0;
  assert.equal((await post({ firstName: "Ann", email: "ann@example.com" })).status, 200, "list failure does not block the unlock");
  failList = false; failSync = true;
  assert.equal((await post({ firstName: "Ann", email: "ann@example.com" })).status, 502, "contact failure is reported");

  let last = 0;
  for (let i = 0; i < 4; i++) last = (await post({ firstName: "Ann", email: "ann@example.com" })).status;
  assert.equal(last, 429, "rate limit");
});

test("build --php points the page at lead.php and protects the settings file", () => {
  const out = mkdtempSync(join(tmpdir(), "fact-dphp-"));
  spawnSync("node", ["scripts/build-site.mjs", "--php", "--out", out, "--quiet"], { env: { ...process.env, SITE_URL: "https://example.com/a/b/" } });
  const cfg = spawnSync("cat", [join(out, "config.js")]).stdout.toString();
  assert.match(cfg, /leadEndpoint: "\/a\/b\/lead\.php"/);
  const ht = spawnSync("cat", [join(out, ".htaccess")]).stdout.toString();
  assert.match(ht, /lead-config/);
  assert.equal(spawnSync("test", ["-f", join(out, "lead.php")]).status, 0);
});
