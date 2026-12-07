const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error" && !/fonts\.g|ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  await page.route("**/api/lead", (r) => r.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  await page.goto("http://localhost:8080/");
  await page.waitForSelector("#quiz-card .opt");
  // Answer: beginner profile
  const picks = [0, 0, 0, 0, 0];
  for (let i = 0; i < 5; i++) {
    await page.locator("#quiz-card .opt").nth(picks[i]).click();
    await page.click("#q-next");
  }
  await page.waitForSelector("#results:not([hidden])");
  console.log("title:", await page.textContent("#res-title"));
  console.log("fit rows:", await page.locator(".fitrow").count());
  await page.waitForSelector("#chart svg");
  console.log("selected chips:", await page.locator("#chips input:checked").count());
  console.log("stats columns:", await page.locator("#stats thead th").count());
  await page.screenshot({ path: "test/shot-desktop-top.png", fullPage: true });

  // Results CTAs, locked sections, item picker
  console.log("CTAs:", (await page.locator(".cta-row a").allTextContents()).join(" | "));
  console.log("learn locked:", await page.locator("#learn-veil").isVisible(), "| shapes locked:", await page.locator("#pentas-veil").isVisible(), "| shapes drawn:", await page.locator("#pentas .penta").count());
  console.log("plain cards:", await page.locator(".plain-card").count(), "| stats hidden by default:", !(await page.locator("#stats").isVisible()));
  await page.click("#detail-btn");
  console.log("detail shows stats:", await page.locator("#stats").isVisible(), "| scale control:", await page.locator("#seg-scale").isVisible());
  const lbl0 = await page.locator("#stats thead th").nth(1).textContent();
  await page.locator('#items input[value="QQQ"]').check({ force: true });
  const lbl1 = await page.locator("#stats thead th").nth(1).textContent();
  console.log("item picker changes column:", lbl0.trim(), "->", lbl1.trim());
  await page.locator('#items input[value="SPY"]').check({ force: true });
  // 20 year window excludes shorter-history assets
  await page.locator("#seg-win label", { hasText: "20 years" }).click();
  console.log("notes at 20y:", (await page.locator("#notes .note").allTextContents()).join(" | "));
  // MYR toggle changes the final value text
  const before = await page.locator("#stats tbody tr").first().textContent();
  await page.locator("#seg-cur label", { hasText: "MYR" }).click();
  const after = await page.locator("#stats tbody tr").first().textContent();
  console.log("MYR changes numbers:", before !== after, "|", after.slice(0, 60));
  // Third asset opens gate
  await page.locator("#seg-win label", { hasText: "5 years" }).click();
  const third = page.locator("#chips label").nth(2);
  await third.click();
  console.log("gate open after 3rd pick:", await page.evaluate(() => document.querySelector("#gate").open));
  // Bad email
  await page.fill("#g-name", "Test");
  await page.fill("#g-email", "nope");
  await page.click("#g-submit");
  console.log("error shown:", await page.textContent("#g-err"));
  await page.fill("#g-email", "test@example.com");
  await page.check("#g-consent");
  await page.click("#g-submit");
  await page.waitForSelector(".thanks");
  console.log("unlocked, thanks shown; corr veil hidden:", await page.locator("#corr-veil").isHidden());
  await third.click().catch(() => {});
  console.log("selected after unlock:", await page.locator("#chips input:checked").count());
  // Select all
  for (let i = 0; i < 5; i++) { const inp = page.locator("#chips input").nth(i); if (!(await inp.isChecked())) await page.locator("#chips label").nth(i).click(); }
  console.log("all selected:", await page.locator("#chips input:checked").count());
  console.log("after unlock, learn veil hidden:", await page.locator("#learn-veil").isHidden(), "| shapes veil hidden:", await page.locator("#pentas-veil").isHidden());
  console.log("bonds info box:", await page.locator(".edu-box").count(), "| currency note:", (await page.locator("#notes .note.warn").count()));
  await page.screenshot({ path: "test/shot-desktop-all.png", fullPage: true });

  // Mobile
  const m = await browser.newPage({ viewport: { width: 390, height: 800 } });
  await m.route("**/api/lead", (r) => r.fulfill({ status: 200, body: "{}" }));
  await m.goto("http://localhost:8080/");
  await m.waitForSelector("#quiz-card .opt");
  for (let i = 0; i < 5; i++) { await m.locator("#quiz-card .opt").nth(1).click(); await m.click("#q-next"); }
  await m.waitForSelector("#chart svg");
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log("mobile horizontal overflow px:", overflow);
  await m.screenshot({ path: "test/shot-mobile.png", fullPage: true });
  console.log("console errors:", errors.length ? errors : "none");
  await browser.close();
})();
