// Page-load check: external requests, bytes, layout shift, largest paint, console warnings, keyboard focus.
// Run with the built site served: node server.mjs --dev-data, then NODE_PATH=$(npm root -g) node test/perf.cjs
const { chromium, devices } = require("playwright");
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await ctx.newPage();
  const reqs = [], warns = [];
  page.on("response", async (r) => { const b = await r.body().catch(() => Buffer.alloc(0)); reqs.push([r.url(), r.status(), r.headers()["content-encoding"] || "", Number(r.headers()["content-length"] || b.length)]); });
  page.on("console", (m) => { if (["warning", "error"].includes(m.type())) warns.push(m.text()); });
  await page.addInitScript(() => {
    window.__cls = 0; window.__lcp = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  await page.goto("http://localhost:8080/", { waitUntil: "networkidle" });
  await page.waitForSelector("#chart svg");
  await page.waitForTimeout(600);
  const m = await page.evaluate(() => ({ cls: window.__cls, lcp: Math.round(window.__lcp), fonts: [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family) }));
  const hosts = [...new Set(reqs.map(([u]) => new URL(u).host))];
  const bytes = reqs.reduce((a, r) => a + r[3], 0);
  console.log("requests:", reqs.length, "| hosts:", hosts.join(", "), "| transferred approx:", Math.round(bytes / 1024), "KB");
  for (const [u, s, e, b] of reqs) console.log("  ", s, (e || "-").padEnd(4), String(b).padStart(7), u.replace("http://localhost:8080", ""));
  console.log("CLS:", m.cls.toFixed(4), "| LCP ms:", m.lcp, "| fonts loaded:", [...new Set(m.fonts)].join(", "));
  console.log("warnings/errors:", warns.length ? warns : "none");

  // Keyboard: choose a different example with the arrow keys, focus must stay in the picker
  await page.locator('#items input[value="SPY"]').focus();
  await page.keyboard.press("ArrowRight");
  const kept = await page.evaluate(() => document.activeElement?.closest("#items") !== null && document.activeElement?.name?.startsWith("pick-"));
  console.log("focus stays in example picker after arrow key:", kept);
  await browser.close();
})();
