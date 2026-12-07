#!/usr/bin/env node
// Sanity checks for public/data/series.json. Run after build-data. Exits with an error if anything looks wrong.
// Usage: node scripts/check-data.mjs [path]
import { readFile } from "node:fs/promises";
const path = process.argv[2] || new URL("../public/data/series.json", import.meta.url);
const d = JSON.parse(await readFile(path, "utf8"));
const errors = [];
const idx = (ym) => { const [y, m] = ym.split("-").map(Number); return y * 12 + m - 1; };
const EXPECTED = ["SPY", "QQQ", "AAPL", "IEF", "TLT", "SHY", "EURUSD", "JPYUSD", "MYRUSD", "BTC", "ETH", "XAU", "XAG"];
const CLASSES = ["stocks", "bonds", "currencies", "virtual", "commodities"];

if (d.synthetic) errors.push("File is flagged synthetic (sample data). Do not publish.");
if (!d.asOf || !d.generated || !d.source) errors.push("Missing asOf, generated or source.");
for (const id of EXPECTED) if (!d.assets?.some((a) => a.id === id)) errors.push(`Missing item ${id}.`);
for (const c of CLASSES) if (!d.assets?.some((a) => a.classId === c)) errors.push(`No items for class ${c}.`);
const asOf = d.asOf ? idx(d.asOf) : NaN;
const now = new Date(); const nowIdx = now.getFullYear() * 12 + now.getMonth();
if (!(nowIdx - asOf >= 1 && nowIdx - asOf <= 3)) errors.push(`asOf ${d.asOf} is not the last complete month or close to it.`);
for (const a of d.assets || []) {
  const end = idx(a.start) + a.r.length - 1;
  if (end !== asOf) errors.push(`${a.id} ends ${end - asOf} months from asOf.`);
  if (a.r.some((x) => !Number.isFinite(x))) errors.push(`${a.id} has a non-numeric return.`);
  const big = a.r.filter((x) => x < -0.6 || x > 1.5).length;
  if (big) errors.push(`${a.id} has ${big} monthly returns beyond -60% or +150%, please inspect.`);
  if (a.r.length < 24) errors.push(`${a.id} has under 24 months.`);
  if (a.id === "MYRUSD" && a.r.every((x) => x === 0)) errors.push("MYRUSD is all zeros.");
  console.log(`${a.id.padEnd(7)} ${a.start}  ${String(a.r.length).padStart(4)} months${a.imputedDividends?.length ? `  imputed: ${a.imputedDividends.join(",")}` : ""}`);
}
const fxEnd = d.fx ? idx(d.fx.start) + d.fx.rate.length - 1 : NaN;
if (fxEnd !== asOf) errors.push("USD/MYR does not end at asOf.");
if (d.fx && d.fx.rate.some((x) => !(x > 0))) errors.push("USD/MYR has a non-positive rate.");
if (errors.length) { console.error("\nFAILED:\n- " + errors.join("\n- ")); process.exit(1); }
console.log("\nAll checks passed.");
