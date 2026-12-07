import test from "node:test";
import assert from "node:assert/strict";
import { completeMonthlyCloses, lastUnbrokenRun, cleanDividends, monthlyTotalReturns, invertCloses } from "../scripts/lib.mjs";
import { metrics, returnsInCurrency, windowSlice, rankFit, ymToIndex, indexToYm, correlation, RATINGS } from "../public/metrics.js";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

// Real month-end closes for gold (XAU/USD) returned by Twelve Data on 2026-10-29.
// The 2026-10-01 bar is the month in progress and must be dropped.
const GOLD = [
  ["2026-10-01", 4031.72761], ["2026-09-01", 4157.33984], ["2026-08-01", 4448.91992], ["2026-07-01", 4042.66992],
  ["2026-06-01", 4008.47998], ["2026-05-01", 4539.27002], ["2026-04-01", 4622.58984], ["2026-03-01", 4672.0097656],
  ["2026-02-01", 5277.8999], ["2026-01-01", 4865.3501], ["2025-12-01", 4315.089844], ["2025-11-01", 4230.62988],
  ["2025-10-01", 4002.28003], ["2025-09-01", 3858.51001], ["2025-08-01", 3448], ["2025-07-01", 3290.32007],
  ["2025-06-01", 3303.68994],
].map(([datetime, close]) => ({ datetime, close }));

test("current month in progress is dropped", () => {
  const c = completeMonthlyCloses(GOLD, "2026-10-29");
  assert.equal(c.at(-1).ym, "2026-09");
  assert.equal(c[0].ym, "2025-06");
  assert.equal(c.length, 16);
});

test("no dividends: chained returns equal the price ratio", () => {
  const c = lastUnbrokenRun(completeMonthlyCloses(GOLD, "2026-10-29"));
  const { start, r } = monthlyTotalReturns(c, null);
  assert.equal(start, "2025-07");
  assert.equal(r.length, 15);
  const prod = r.reduce((p, x) => p * (1 + x), 1);
  close(prod, 4157.33984 / 3303.68994);
});

test("a missing month breaks the price history", () => {
  const c = [{ ym: "2020-01", close: 1 }, { ym: "2020-02", close: 1 }, { ym: "2020-04", close: 1 }, { ym: "2020-05", close: 1 }];
  assert.deepEqual(lastUnbrokenRun(c).map((x) => x.ym), ["2020-04", "2020-05"]);
});

// Real SPY closes and dividends (Twelve Data, 2026-10-29).
test("SPY total return adds the dividend in its month", () => {
  const closes = [
    ["2025-08", 645.049988], ["2025-09", 666.17999], ["2025-10", 682.059998], ["2025-11", 683.39001],
    ["2025-12", 681.91998], ["2026-01", 691.96997],
  ].map(([ym, close]) => ({ ym, close }));
  const divs = { "2025-09": 1.831, "2025-12": 1.993 };
  const { start, r } = monthlyTotalReturns(closes, divs);
  assert.equal(start, "2025-09");
  close(r[0], (666.17999 + 1.831) / 645.049988 - 1);
  close(r[1], 682.059998 / 666.17999 - 1); // no dividend in October
  close(r[3], (681.91998 + 1.993) / 683.39001 - 1);
});

// Real IEF dividend dates: payments stop after 2007-07 and resume 2011-04.
test("long dividend gap is a break, history starts after it", () => {
  const divs = [
    ["2007-04-02", 0.321919], ["2007-07-02", 0.313321],
    ["2011-04-01", 0.248253], ["2011-05-02", 0.2414], ["2011-06-01", 0.244437],
    ["2011-07-01", 0.23064], ["2011-08-01", 0.238186], ["2011-09-01", 0.229073],
  ].map(([ex_date, amount]) => ({ ex_date, amount }));
  const c = cleanDividends(divs, "monthly");
  assert.equal(c.validFromYm, "2011-04");
});

// Real SPY dividend dates: the 2012 September payment is absent from the source.
test("a single missing quarter is imputed and reported", () => {
  const divs = [
    ["2011-12-16", 0.77013], ["2012-03-16", 0.61389], ["2012-06-15", 0.68826],
    ["2012-12-21", 1.02183], ["2013-03-15", 0.69372],
  ].map(([ex_date, amount]) => ({ ex_date, amount }));
  const c = cleanDividends(divs, "quarterly");
  assert.deepEqual(c.imputed, ["2012-09"]);
  close(c.byYm["2012-09"], (0.68826 + 1.02183) / 2);
  assert.equal(c.validFromYm, "2011-12");
});

test("months index round trip", () => {
  assert.equal(indexToYm(ymToIndex("2026-09")), "2026-09");
});

test("MYR conversion compounds the currency move", () => {
  const asset = { start: "2020-02", r: [0.1] };
  const fx = { start: "2020-01", rate: [4, 4.4] };
  const s = returnsInCurrency(asset, fx, "MYR");
  close(s.r[0], 1.1 * 1.1 - 1);
  assert.equal(returnsInCurrency(asset, { start: "2020-02", rate: [4.4] }, "MYR"), null);
});

test("metrics: drawdown, recovery, best and worst calendar year", () => {
  // 24 months from Jan 2020. Year 2020: +10% in Jan, -20% in Feb, then flat, 2021: +5% in Jun, flat otherwise.
  const r = Array(24).fill(0);
  r[0] = 0.1; r[1] = -0.2; r[17] = 0.5; // Jun 2021 recovers the fall
  const slice = { firstIdx: ymToIndex("2020-01"), r };
  const m = metrics(slice);
  close(m.maxDD, -0.2);
  assert.equal(indexToYm(m.ddPeakIdx), "2020-01");
  assert.equal(indexToYm(m.ddTroughIdx), "2020-02");
  assert.equal(m.recovered, true);
  assert.equal(m.recoveryMonths, 16); // Feb 2020 trough to Jun 2021
  close(m.bestYear.ret, 1.1 * 0.8 * 1.5 / 1.1 / 0.8 - 1 + 0); // 2021 only: +50%
  assert.equal(m.bestYear.year, 2021);
  assert.equal(m.worstYear.year, 2020);
  close(m.worstYear.ret, 1.1 * 0.8 - 1);
});

test("windowSlice returns null without enough history", () => {
  const s = { startIdx: ymToIndex("2020-01"), r: Array(30).fill(0.01) };
  assert.equal(windowSlice(s, 5, ymToIndex("2022-06")), null);
  const w = windowSlice(s, 2, ymToIndex("2022-06"));
  assert.equal(w.r.length, 24);
  assert.equal(indexToYm(w.firstIdx), "2020-07");
});

test("correlation of identical and opposite series", () => {
  close(correlation([1, 2, 3, 4], [2, 4, 6, 8]), 1);
  close(correlation([1, 2, 3, 4], [4, 3, 2, 1]), -1);
});

test("rankFit: a beginner with small capital and low risk appetite", () => {
  const needs = { capital: 3, complexity: 3, experience: 3, risk: 3, versatility: 2 };
  const ranked = rankFit(needs);
  assert.ok(ranked.every((x) => x.fit >= 0 && x.fit <= 100));
  // Nothing in the toolkit scores 3 everywhere, so no asset is a perfect match for this profile.
  assert.ok(ranked[0].fit < 100);
  // An undemanding profile is covered fully by every asset.
  const easy = rankFit({ capital: 1, complexity: 1, experience: 1, risk: 1, versatility: 1 });
  assert.ok(easy.every((x) => x.fit === 100));
  assert.equal(Object.keys(RATINGS).length, 5);
});

// Real TLT dividends: December has two payments (2024-12-02 and 2024-12-18), then February. January is covered.
test("year-end pull-forward is not imputed as a missing January", () => {
  const divs = [
    ["2024-10-01", 0.315755], ["2024-11-01", 0.310541], ["2024-12-02", 0.325021], ["2024-12-18", 0.351],
    ["2025-02-03", 0.312282], ["2025-03-03", 0.289817], ["2025-04-01", 0.325582],
  ].map(([ex_date, amount]) => ({ ex_date, amount }));
  const c = cleanDividends(divs, "monthly");
  assert.deepEqual(c.imputed, []);
  assert.equal(c.byYm["2025-01"], undefined);
  assert.equal(c.validFromYm, "2024-10");
});

// Real TLT: a genuinely missing mid-year month (2012-07 between 2012-06-01 and 2012-08-01) is still imputed
// when neighbours are monthly, but the sparse 2011-2012 record is a break.
test("sparse early record is a break, history starts at the monthly run", () => {
  const divs = [
    ["2011-04-01", 0.385824], ["2011-08-01", 0.325165], ["2011-12-27", 0.379859], ["2012-03-01", 0.266781],
    ["2012-06-01", 0.262652], ["2012-08-01", 0.272515], ["2012-12-26", 0.26825],
    ["2013-02-01", 0.260183], ["2013-03-01", 0.253853], ["2013-04-01", 0.255129],
  ].map(([ex_date, amount]) => ({ ex_date, amount }));
  const c = cleanDividends(divs, "monthly");
  assert.ok(c.validFromYm >= "2012-12");
});

test("inverting a pair: USD/MYR up means the ringgit lost value in USD", () => {
  const c = invertCloses([{ ym: "2026-08", close: 4.0 }, { ym: "2026-09", close: 5.0 }]);
  close(c[1].close / c[0].close - 1, 4 / 5 - 1);
  assert.equal(c[0].ym, "2026-08");
});
