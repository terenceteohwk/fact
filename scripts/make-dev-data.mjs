// Writes test/dev-series.json: SYNTHETIC random-walk data for checking the page layout only.
// It is flagged synthetic:true so the page shows a red banner. Never publish this file.
import { writeFile } from "node:fs/promises";
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const norm = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const END = "2026-09";
const idx = (ym) => { const [y, m] = ym.split("-").map(Number); return y * 12 + m - 1; };
const ym = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const mk = (classId, id, short, name, desc, start, mu, sd) => {
  const n = idx(END) - idx(start) + 1;
  return { id, classId, short, name, desc, start, proxy: "SAMPLE", imputedDividends: [],
    r: Array.from({ length: n }, () => Number((mu + sd * norm()).toFixed(6))) };
};
const out = {
  synthetic: true, generated: new Date().toISOString(), source: "SAMPLE DATA, NOT REAL", asOf: END,
  assets: [
    mk("stocks", "SPY", "SPY", "SPDR S&P 500 ETF", "Follows 500 of the largest US companies, a broad and diversified way to hold stocks.", "1996-01", 0.008, 0.045),
    mk("stocks", "QQQ", "QQQ", "Invesco QQQ", "Follows the 100 largest non-financial companies on the Nasdaq, with a heavy weight in technology.", "2013-03", 0.012, 0.055),
    mk("stocks", "AAPL", "AAPL", "Apple Inc.", "One single company, so it is not diversified and its ups and downs are larger. Shown as an example only.", "2013-03", 0.018, 0.075),
    mk("bonds", "IEF", "IEF", "iShares 7-10 Year Treasury Bond ETF", "US government bonds that mature in 7 to 10 years, a middle ground for interest rate sensitivity.", "2011-05", 0.003, 0.02),
    mk("bonds", "TLT", "TLT", "iShares 20+ Year Treasury Bond ETF", "Longer maturities, so prices move more when interest rates change.", "2013-03", 0.002, 0.037),
    mk("bonds", "SHY", "SHY", "iShares 1-3 Year Treasury Bond ETF", "Short maturities, usually the calmest of the three.", "2011-05", 0.002, 0.006),
    mk("currencies", "EURUSD", "EUR/USD", "Euro versus US dollar", "The most traded currency pair. Shown as the value of the euro in US dollars.", "1999-02", 0.0, 0.025),
    mk("currencies", "JPYUSD", "JPY/USD", "Japanese yen versus US dollar", "Shown as the value of the yen in US dollars (the inverse of USD/JPY).", "1999-02", -0.002, 0.028),
    mk("currencies", "MYRUSD", "MYR/USD", "Malaysian ringgit versus US dollar", "Shown as the value of the ringgit in US dollars. In the MYR view this stays flat, since it is measured against itself.", "1999-02", -0.001, 0.02),
    mk("virtual", "BTC", "BTC", "Bitcoin", "The largest virtual asset. Very large swings in both directions.", "2017-09", 0.03, 0.18),
    mk("virtual", "ETH", "ETH", "Ethereum (Ether)", "The second largest virtual asset, with an even wider range of outcomes.", "2018-02", 0.035, 0.22),
    mk("commodities", "XAU", "Gold", "Gold (XAU/USD)", "A long-standing store of value, often looked at when other markets feel uncertain.", "1990-02", 0.006, 0.035),
    mk("commodities", "XAG", "Silver", "Silver (XAG/USD)", "Linked to both investment and industry demand, so it tends to swing more than gold.", "1990-02", 0.006, 0.065),
  ],
  fx: { pair: "USD/MYR", start: "1989-12", rate: [] },
};
let rate = 2.7; const n = idx(END) - idx("1989-12") + 1;
for (let i = 0; i < n; i++) { rate *= 1 + 0.0008 + 0.012 * norm(); out.fx.rate.push(Number(rate.toFixed(4))); }
await writeFile(new URL("../test/dev-series.json", import.meta.url), JSON.stringify(out));
console.log("wrote test/dev-series.json (SYNTHETIC)");
