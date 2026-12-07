// Data job helpers: turn raw Twelve Data responses into monthly total returns.
// Pure functions, no network. Covered by test/lib.test.mjs.

export function ymOf(dateStr) {
  return dateStr.slice(0, 7);
}

function ymIdx(ym) {
  const [y, m] = ym.split("-").map(Number);
  return y * 12 + (m - 1);
}

function idxYm(i) {
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/**
 * Twelve Data monthly bars are dated the first of the month and the newest bar is the month in progress.
 * Keep only complete months: every bar before the month containing `todayStr`.
 * values: [{ datetime, close }] in any order. Returns [{ ym, close }] ascending.
 */
export function completeMonthlyCloses(values, todayStr) {
  const currentYm = ymOf(todayStr);
  return values
    .map((v) => ({ ym: ymOf(v.datetime), close: Number(v.close) }))
    .filter((v) => v.ym < currentYm && Number.isFinite(v.close) && v.close > 0)
    .sort((a, b) => (a.ym < b.ym ? -1 : 1));
}

/**
 * Splits closes at any missing month. Returns the last unbroken run.
 * A missing month in the price history would silently turn two months into one, so we do not bridge it.
 */
export function lastUnbrokenRun(closes) {
  let start = 0;
  for (let i = 1; i < closes.length; i++) {
    if (ymIdx(closes[i].ym) - ymIdx(closes[i - 1].ym) !== 1) start = i;
  }
  return closes.slice(start);
}

/**
 * Checks a dividend history for missing payments.
 * freq: "monthly" | "quarterly".
 * Single isolated missing periods are imputed as the mean of the payments either side (and reported).
 * Two or more consecutive missing periods are treated as a break: history before the break is not used.
 * Returns { byYm, imputed, validFromYm } where byYm maps "YYYY-MM" to the summed payment.
 */
export function cleanDividends(divs, freq) {
  const byYm = {};
  // Year-end pull-forward: iShares bond ETFs declare the January payment in late December, so December has
  // two payments (or one dated after the 14th) and January has none. That January is covered, not missing.
  const count = {}, lateInMonth = {};
  for (const d of divs) {
    const ym = ymOf(d.ex_date);
    byYm[ym] = (byYm[ym] || 0) + Number(d.amount);
    count[ym] = (count[ym] || 0) + 1;
    if (Number(d.ex_date.slice(8, 10)) >= 15) lateInMonth[ym] = true;
  }
  const coveredByYearEnd = (ym) => freq === "monthly" && ym.endsWith("-01") &&
    (() => { const prev = `${Number(ym.slice(0, 4)) - 1}-12`; return (count[prev] || 0) >= 2 || lateInMonth[prev]; })();
  const yms = Object.keys(byYm).sort();
  if (yms.length === 0) return { byYm, imputed: [], validFromYm: null };

  // Period key: month for monthly payers, calendar quarter for quarterly payers.
  const period = (ym) => (freq === "monthly" ? ymIdx(ym) : Math.floor(ymIdx(ym) / 3));
  const periodsPresent = new Map();
  for (const ym of yms) {
    const p = period(ym);
    periodsPresent.set(p, (periodsPresent.get(p) || 0) + byYm[ym]);
  }
  const ps = [...periodsPresent.keys()].sort((a, b) => a - b);
  const first = ps[0], last = ps[ps.length - 1];

  const imputed = [];
  let validFromPeriod = first;
  let p = first;
  while (p <= last) {
    if (periodsPresent.has(p)) { p++; continue; }
    if (freq === "monthly" && coveredByYearEnd(idxYm(p))) { periodsPresent.set(p, 0); p++; continue; }
    let q = p;
    while (q <= last && !periodsPresent.has(q)) q++;
    const missing = q - p;
    if (missing === 1) {
      const fill = (periodsPresent.get(p - 1) + periodsPresent.get(q)) / 2;
      // Place the imputed payment in the middle month of the period (monthly: that month).
      const ym = freq === "monthly" ? idxYm(p) : idxYm(p * 3 + 2);
      byYm[ym] = (byYm[ym] || 0) + fill;
      periodsPresent.set(p, fill);
      imputed.push(ym);
    } else {
      validFromPeriod = q; // break: only trust history from the next payment onward
    }
    p = q;
  }
  const validFromYm = yms.find((ym) => period(ym) >= validFromPeriod);
  return { byYm, imputed, validFromYm };
}

/**
 * Monthly total returns. r_m = (close_m + dividends paid in month m) / close_(m-1) - 1.
 * Dividends are assumed reinvested at the month-end close, which is a close approximation for monthly data.
 * closes: ascending [{ym, close}] with no missing months.
 * divsByYm: { "YYYY-MM": amount } or null for assets that pay nothing.
 * minStartYm: first month for which the return may be reported (from the dividend gap check).
 * Returns { start, r } where r[0] is the return of month `start`.
 */
export function monthlyTotalReturns(closes, divsByYm, minStartYm = null) {
  const r = [];
  let start = null;
  for (let i = 1; i < closes.length; i++) {
    const ym = closes[i].ym;
    if (minStartYm && ym < minStartYm) continue;
    const div = divsByYm ? divsByYm[ym] || 0 : 0;
    if (start === null) start = ym;
    r.push((closes[i].close + div) / closes[i - 1].close - 1);
  }
  return { start, r };
}

/** Month-end rates for the FX series, ascending and unbroken. */
export function fxRates(closes) {
  const run = lastUnbrokenRun(closes);
  return { start: run[0].ym, rate: run.map((c) => Number(c.close.toFixed(5))) };
}

/** Quote inversion for currency pairs: USD/JPY closes become the value of one yen in US dollars. */
export function invertCloses(closes) {
  return closes.map((c) => ({ ...c, close: 1 / c.close }));
}
