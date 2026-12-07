// F.A.C.T. Explorer: pure calculation helpers.
// Used by the browser app and by the Node tests. No DOM access in this file.

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function ymToIndex(ym) {
  const [y, m] = ym.split("-").map(Number);
  return y * 12 + (m - 1);
}

export function indexToYm(i) {
  const y = Math.floor(i / 12);
  const m = (i % 12) + 1;
  return `${y}-${String(m).padStart(2, "0")}`;
}

export function fmtYm(ym) {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function fmtIndex(i) {
  return fmtYm(indexToYm(i));
}

/**
 * Returns monthly returns for an asset in the chosen currency.
 * asset: { start: "YYYY-MM", r: number[] } where r[0] is the return of the start month.
 * fx: { start: "YYYY-MM", rate: number[] } month-end USD/MYR.
 * currency: "USD" | "MYR"
 * Returns { startIdx, r } or null when the FX series cannot cover the asset.
 */
export function returnsInCurrency(asset, fx, currency) {
  const startIdx = ymToIndex(asset.start);
  if (currency === "USD") return { startIdx, r: asset.r.slice() };
  const fxStart = ymToIndex(fx.start);
  const out = [];
  for (let k = 0; k < asset.r.length; k++) {
    const i = startIdx + k;
    const a = fx.rate[i - fxStart];
    const b = fx.rate[i - 1 - fxStart];
    if (!(a > 0) || !(b > 0)) return null;
    out.push((1 + asset.r[k]) * (a / b) - 1);
  }
  return { startIdx, r: out };
}

/**
 * Slice of an asset's returns for the last `years` years ending at asOfIdx (inclusive).
 * Returns null when the asset does not have enough history.
 */
export function windowSlice(series, years, asOfIdx) {
  const n = years * 12;
  const first = asOfIdx - n + 1;
  if (series.startIdx > first) return null;
  const from = first - series.startIdx;
  const r = series.r.slice(from, from + n);
  if (r.length !== n) return null;
  return { firstIdx: first, r };
}

export function growth(r, base = 1000) {
  const out = [base];
  for (const x of r) out.push(out[out.length - 1] * (1 + x));
  return out;
}

export function stdev(a) {
  const n = a.length;
  if (n < 2) return 0;
  const m = a.reduce((s, x) => s + x, 0) / n;
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1));
}

export function correlation(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  const ma = a.reduce((s, x) => s + x, 0) / n;
  const mb = b.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) {
    sab += (a[i] - ma) * (b[i] - mb);
    saa += (a[i] - ma) ** 2;
    sbb += (b[i] - mb) ** 2;
  }
  if (saa === 0 || sbb === 0) return null;
  return sab / Math.sqrt(saa * sbb);
}

/**
 * Metrics for a window slice. slice = { firstIdx, r }.
 * Drawdown is measured on month-end values, so intra-month falls are not captured.
 */
export function metrics(slice) {
  const r = slice.r;
  const n = r.length;
  const g = growth(r, 1);
  const total = g[n] - 1;
  const cagr = Math.pow(g[n], 12 / n) - 1;
  const vol = stdev(r) * Math.sqrt(12);
  const positive = r.filter((x) => x > 0).length / n;

  // Max drawdown on month-end values. g[0] is the value at the end of the month before the window.
  let peak = g[0], peakI = 0, maxDD = 0, ddPeakI = 0, ddTroughI = 0;
  for (let i = 1; i <= n; i++) {
    if (g[i] > peak) { peak = g[i]; peakI = i; }
    const dd = g[i] / peak - 1;
    if (dd < maxDD) { maxDD = dd; ddPeakI = peakI; ddTroughI = i; }
  }
  let recoveredI = null;
  if (maxDD < 0) {
    const target = g[ddPeakI];
    for (let i = ddTroughI + 1; i <= n; i++) {
      if (g[i] >= target) { recoveredI = i; break; }
    }
  }
  // g[i] is the value at the end of month index (firstIdx - 1 + i)
  const at = (i) => slice.firstIdx - 1 + i;

  // Calendar years fully inside the window
  const years = {};
  for (let k = 0; k < n; k++) {
    const idx = slice.firstIdx + k;
    const y = Math.floor(idx / 12);
    (years[y] ||= []).push(r[k]);
  }
  let best = null, worst = null;
  for (const [y, arr] of Object.entries(years)) {
    if (arr.length !== 12) continue;
    const ret = arr.reduce((p, x) => p * (1 + x), 1) - 1;
    if (!best || ret > best.ret) best = { year: Number(y), ret };
    if (!worst || ret < worst.ret) worst = { year: Number(y), ret };
  }

  return {
    months: n,
    total,
    cagr,
    vol,
    positive,
    maxDD,
    ddPeakIdx: maxDD < 0 ? at(ddPeakI) : null,
    ddTroughIdx: maxDD < 0 ? at(ddTroughI) : null,
    recoveryMonths: recoveredI === null ? null : recoveredI - ddTroughI,
    recovered: maxDD < 0 ? recoveredI !== null : true,
    bestYear: best,
    worstYear: worst,
  };
}

// ---------------------------------------------------------------------------
// F.A.C.T. ratings, read from the toolkit radar charts (page 5 of the toolkit).
// Scale: 3 stars = most accessible for a retail beginner, 1 star = most demanding.
// Factors: capital (low capital need = 3), complexity (simple = 3), experience (less needed = 3),
// risk (lower exposure = 3), versatility (more versatile = 3).
export const FACTORS = [
  { id: "capital", label: "Capital Requirements" },
  { id: "complexity", label: "Complexity" },
  { id: "experience", label: "Experience level" },
  { id: "risk", label: "Risk Exposure" },
  { id: "versatility", label: "Versatility of Asset" },
];

export const RATINGS = {
  bonds: { capital: 1, complexity: 1, experience: 1, risk: 3, versatility: 1 },
  stocks: { capital: 2, complexity: 2, experience: 2, risk: 2, versatility: 3 },
  currencies: { capital: 3, complexity: 1, experience: 1, risk: 1, versatility: 1 },
  virtual: { capital: 3, complexity: 1, experience: 1, risk: 1, versatility: 1 },
  commodities: { capital: 1, complexity: 1, experience: 1, risk: 1, versatility: 1 },
};

/**
 * needs: for each factor, the rating level you need an asset to reach to feel comfortable (1 to 3).
 * Returns assets ranked by how well they cover your needs.
 * shortfall = sum of max(0, need - rating). Maximum possible = 10.
 */
export function rankFit(needs, ratings = RATINGS) {
  const out = Object.entries(ratings).map(([id, rt]) => {
    let shortfall = 0;
    const gaps = [];
    for (const f of FACTORS) {
      const d = Math.max(0, needs[f.id] - rt[f.id]);
      shortfall += d;
      if (d > 0) gaps.push(f.id);
    }
    const area = FACTORS.reduce((s, f) => s + rt[f.id], 0);
    return { id, shortfall, fit: Math.round(100 * (1 - shortfall / 10)), gaps, area };
  });
  out.sort((a, b) => a.shortfall - b.shortfall || b.area - a.area);
  return out;
}
