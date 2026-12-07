#!/usr/bin/env node
// Builds public/data/series.json from the Twelve Data REST API.
// Run:  TWELVE_DATA_API_KEY=xxxx node scripts/build-data.mjs
// Needs Node 18 or later. The key is read from the environment and never written to disk.
//
// Output holds derived monthly total returns (not raw price bars), plus month-end USD/MYR.

import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { completeMonthlyCloses, lastUnbrokenRun, cleanDividends, monthlyTotalReturns, fxRates, invertCloses } from "./lib.mjs";

const KEY = process.env.TWELVE_DATA_API_KEY;
if (!KEY) {
  console.error("Set TWELVE_DATA_API_KEY in the environment.");
  process.exit(1);
}

const BASE = "https://api.twelvedata.com";
const TODAY = new Date().toISOString().slice(0, 10);
const START = "1990-01-01";

// Examples for each asset class in the F.A.C.T. Toolkit. Two to three per class.
// freq: how often the instrument pays dividends (null = no dividends, price only).
// invert: the quote is USD per foreign unit, so we flip it to show the value of the foreign currency in USD.
const ITEMS = [
  { classId: "stocks", id: "SPY", short: "SPY", symbol: "SPY", freq: "quarterly", name: "SPDR S&P 500 ETF",
    desc: "Follows 500 of the largest US companies, a broad and diversified way to hold stocks.", note: "Total return: price change plus dividends." },
  { classId: "stocks", id: "QQQ", short: "QQQ", symbol: "QQQ", freq: "quarterly", name: "Invesco QQQ",
    desc: "Follows the 100 largest non-financial companies on the Nasdaq, with a heavy weight in technology.", note: "Total return: price change plus dividends." },
  { classId: "stocks", id: "AAPL", short: "AAPL", symbol: "AAPL", freq: "quarterly", name: "Apple Inc.",
    desc: "One single company, so it is not diversified and its ups and downs are larger. Shown as an example only.", note: "Total return: price change plus dividends." },
  { classId: "bonds", id: "IEF", short: "IEF", symbol: "IEF", freq: "monthly", name: "iShares 7-10 Year Treasury Bond ETF",
    desc: "US government bonds that mature in 7 to 10 years, a middle ground for interest rate sensitivity.", note: "Total return: price change plus interest paid out as dividends." },
  { classId: "bonds", id: "TLT", short: "TLT", symbol: "TLT", freq: "monthly", name: "iShares 20+ Year Treasury Bond ETF",
    desc: "Longer maturities, so prices move more when interest rates change.", note: "Total return: price change plus interest paid out as dividends." },
  { classId: "bonds", id: "SHY", short: "SHY", symbol: "SHY", freq: "monthly", name: "iShares 1-3 Year Treasury Bond ETF",
    desc: "Short maturities, usually the calmest of the three.", note: "Total return: price change plus interest paid out as dividends." },
  { classId: "currencies", id: "EURUSD", short: "EUR/USD", symbol: "EUR/USD", freq: null, name: "Euro versus US dollar",
    desc: "The most traded currency pair. Shown as the value of the euro in US dollars.", note: "Price change only. Interest differences between currencies are not included." },
  { classId: "currencies", id: "JPYUSD", short: "JPY/USD", symbol: "USD/JPY", invert: true, freq: null, name: "Japanese yen versus US dollar",
    desc: "Shown as the value of the yen in US dollars (the inverse of USD/JPY).", note: "Price change only. Interest differences between currencies are not included." },
  { classId: "currencies", id: "MYRUSD", short: "MYR/USD", symbol: "USD/MYR", invert: true, freq: null, name: "Malaysian ringgit versus US dollar",
    desc: "Shown as the value of the ringgit in US dollars. In the MYR view this stays flat, since it is measured against itself.", note: "Price change only. Interest differences between currencies are not included." },
  { classId: "virtual", id: "BTC", short: "BTC", symbol: "BTC/USD", freq: null, name: "Bitcoin",
    desc: "The largest virtual asset. Very large swings in both directions.", note: "Price change only. History is shorter than other assets." },
  { classId: "virtual", id: "ETH", short: "ETH", symbol: "ETH/USD", freq: null, name: "Ethereum (Ether)",
    desc: "The second largest virtual asset, with an even wider range of outcomes.", note: "Price change only. History is shorter than other assets." },
  { classId: "commodities", id: "XAU", short: "Gold", symbol: "XAU/USD", freq: null, name: "Gold (XAU/USD)",
    desc: "A long-standing store of value, often looked at when other markets feel uncertain.", note: "Spot price change only. Gold pays no income." },
  { classId: "commodities", id: "XAG", short: "Silver", symbol: "XAG/USD", freq: null, name: "Silver (XAG/USD)",
    desc: "Linked to both investment and industry demand, so it tends to swing more than gold.", note: "Spot price change only. Silver pays no income." },
];
const FX = { symbol: "USD/MYR" };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, params, attempt = 1) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `apikey ${KEY}` } });
  const body = await res.json().catch(() => ({}));
  if ((res.status === 429 || body.code === 429) && attempt < 5) {
    await sleep(15000 * attempt);
    return api(path, params, attempt + 1);
  }
  if (!res.ok || body.status === "error") {
    throw new Error(`Twelve Data ${path} ${params.symbol}: ${body.message || res.status}`);
  }
  return body;
}

async function closesFor(symbol) {
  const body = await api("/time_series", {
    symbol, interval: "1month", start_date: START, end_date: TODAY, order: "asc", outputsize: 5000, adjust: "splits",
  });
  return completeMonthlyCloses(body.values || [], TODAY);
}

async function dividendsFor(symbol) {
  const body = await api("/dividends", { symbol, start_date: START, end_date: TODAY });
  return body.dividends || [];
}

const out = { generated: new Date().toISOString(), source: "Twelve Data (twelvedata.com)", assets: [], fx: null };

for (const a of ITEMS) {
  let closes = lastUnbrokenRun(await closesFor(a.symbol));
  if (a.invert) closes = invertCloses(closes);
  let divsByYm = null, imputed = [], minStart = null;
  if (a.freq) {
    const clean = cleanDividends(await dividendsFor(a.symbol), a.freq);
    divsByYm = clean.byYm;
    imputed = clean.imputed;
    minStart = clean.validFromYm;
  }
  const { start, r } = monthlyTotalReturns(closes, divsByYm, minStart);
  if (!start || r.length < 24) throw new Error(`Not enough clean history for ${a.symbol}`);
  out.assets.push({
    id: a.id, classId: a.classId, short: a.short, name: a.name, desc: a.desc, note: a.note, proxy: a.symbol,
    start, r: r.map((x) => Number(x.toFixed(6))),
    imputedDividends: imputed,
  });
  // The last close is printed so it can be eyeballed against the exchange (confirms prices are not dividend-adjusted).
  console.log(`${a.id}: ${start} to ${closes.at(-1).ym}, ${r.length} months, last close ${closes.at(-1).close.toFixed(4)}${imputed.length ? `, imputed ${imputed.join(",")}` : ""}`);
  await sleep(1200);
}

out.fx = { pair: FX.symbol, ...fxRates(await closesFor(FX.symbol)) };
out.asOf = out.assets.map((a) => a.start).length ? latestMonth(out) : null;

function latestMonth(o) {
  // All series end at the same last complete month; take it from the first asset.
  const a = o.assets[0];
  const [y, m] = a.start.split("-").map(Number);
  const idx = y * 12 + (m - 1) + a.r.length - 1;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

// Every series must end in the same month, otherwise windows would misalign.
for (const a of out.assets) {
  const [y, m] = a.start.split("-").map(Number);
  const idx = y * 12 + (m - 1) + a.r.length - 1;
  const end = `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
  if (end !== out.asOf) throw new Error(`${a.id} ends ${end}, expected ${out.asOf}`);
}

const dest = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "data", "series.json");
await mkdir(dirname(dest), { recursive: true });
await writeFile(dest, JSON.stringify(out));
console.log(`Wrote ${dest} (as of ${out.asOf})`);
