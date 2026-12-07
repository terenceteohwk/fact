import {
  FACTORS, RATINGS, rankFit, ymToIndex, indexToYm, fmtYm, fmtIndex,
  returnsInCurrency, windowSlice, growth, metrics, correlation,
} from "./metrics.js";
import { esc, CLASS_NAMES, learnGridHTML, learnTableHTML, classesHTML, faqHTML } from "./content.js";

const CFG = window.FACT_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage can be blocked */ } },
};

const COLORS = { stocks: "#0079C1", bonds: "#6B46C1", currencies: "#2C9F8F", virtual: "#C6006F", commodities: "#B7791F" };
const SHORT = { capital: "Capital", complexity: "Complexity", experience: "Experience", risk: "Risk", versatility: "Versatility" };
const AXIS_DEG = { capital: 36, complexity: 108, experience: 180, risk: 252, versatility: 324 };
const WINDOWS = [1, 5, 10, 20];
const CLASS_ORDER = ["stocks", "bonds", "currencies", "virtual", "commodities"];
const FX_NOTE_TITLE = "A note on currencies for Malaysian residents";
const FX_NOTE = "Under Bank Negara Malaysia's Foreign Exchange Policy, residents may buy and sell foreign currency only in the ways the policy allows, for example through licensed onshore banks and licensed money changers. Dealing in foreign currency with parties or platforms that are not authorised, including online platforms, without the approval of Bank Negara Malaysia may be an offence under the Financial Services Act 2013 and the Islamic Financial Services Act 2013. Currency data here is shown only to explain how exchange rates have moved. It is not an invitation to trade currencies. Please check the current rules with Bank Negara Malaysia, or seek professional advice, before dealing in foreign currency.";
const FREE_LIMIT = 2;

const state = {
  data: null,
  pick: {},
  needs: null,
  ranked: null,
  selected: ["stocks", "commodities"],
  years: 10,
  currency: "USD",
  scale: "linear",
  detail: false,
  unlocked: store.get("fact_unlocked_v1") === "1",
  quizI: 0,
  answers: [],
};

// ---------------------------------------------------------------- Quiz
const QUIZ = [
  { factor: "capital", title: "How much could you comfortably put to work to begin with?",
    help: "Think of money you would not need for everyday life.",
    options: [
      { text: "Under USD 1,000 (roughly RM 4,000)", need: 3 },
      { text: "USD 1,000 to USD 10,000", need: 2 },
      { text: "More than USD 10,000", need: 1 },
    ] },
  { factor: "complexity", title: "How much time can you give to understanding an asset before you invest?",
    help: "Some assets have more moving parts than others.",
    options: [
      { text: "A few hours. I want something I can understand quickly", need: 3 },
      { text: "A few weeks of study", need: 2 },
      { text: "I enjoy going deep, and months of learning is fine", need: 1 },
    ] },
  { factor: "experience", title: "Where are you on your investing journey?",
    help: "There is no wrong answer. Every investor starts somewhere.",
    options: [
      { text: "Just starting out", need: 3 },
      { text: "I have some experience, a few years", need: 2 },
      { text: "I am experienced and comfortable with the markets", need: 1 },
    ] },
  { factor: "risk", title: "If an investment fell 30% in a year, what would you most likely do?",
    help: "Be honest with yourself. Psychology matters as much as strategy.",
    options: [
      { text: "I would lose sleep and want to get out", need: 3 },
      { text: "I would feel uneasy, but hold on", need: 2 },
      { text: "I would see it as part of the journey", need: 1 },
    ] },
  { factor: "versatility", title: "How do you want to be able to use your money?",
    help: "Some assets only reward you when prices rise. Others work in more conditions.",
    options: [
      { text: "Hold steadily for the long term", need: 1 },
      { text: "Hold, and adjust as conditions change", need: 2 },
      { text: "Be able to act whether markets rise, fall, or move sideways", need: 3 },
    ] },
];

function renderQuiz() {
  const card = $("#quiz-card");
  const q = QUIZ[state.quizI];
  const chosen = state.answers[state.quizI];
  const last = state.quizI === QUIZ.length - 1;
  card.innerHTML = `
    <div class="kicker">Question ${state.quizI + 1} of ${QUIZ.length}</div>
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${QUIZ.length}" aria-valuenow="${state.quizI + 1}"><i style="width:${((state.quizI + 1) / QUIZ.length) * 100}%"></i></div>
    <fieldset style="border:0;padding:0;margin:0">
      <legend class="qtitle">${esc(q.title)}</legend>
      <p class="qhelp muted">${esc(q.help)}</p>
      <div class="opts">
        ${q.options.map((o, i) => `
          <label class="opt ${chosen === i ? "sel" : ""}">
            <input type="radio" name="q" value="${i}" ${chosen === i ? "checked" : ""}>
            <b>${esc(o.text)}</b>
          </label>`).join("")}
      </div>
    </fieldset>
    <div class="qnav">
      <button class="btn btn-ghost" type="button" id="q-back" ${state.quizI === 0 ? "disabled" : ""}>Back</button>
      <button class="btn btn-cta" type="button" id="q-next" ${chosen === undefined ? "disabled" : ""}>${last ? "See my profile" : "Next"}</button>
    </div>`;
  card.querySelectorAll("input[name=q]").forEach((inp) =>
    inp.addEventListener("change", () => {
      state.answers[state.quizI] = Number(inp.value);
      renderQuiz();
      $("#q-next")?.focus();
    }));
  $("#q-back").onclick = () => { state.quizI--; renderQuiz(); };
  $("#q-next").onclick = () => {
    if (last) finishQuiz(); else { state.quizI++; renderQuiz(); }
  };
}

function finishQuiz() {
  const needs = {};
  QUIZ.forEach((q, i) => { needs[q.factor] = q.options[state.answers[i]].need; });
  state.needs = needs;
  state.ranked = rankFit(needs);
  state.selected = state.ranked.slice(0, FREE_LIMIT).map((r) => r.id);
  renderResults();
  if (state.data) renderExplorer();
  window.dataLayer?.push({ event: "fact_quiz_complete", top_match: state.ranked[0].id });
  $("#quiz").hidden = true;
  $("#results").hidden = false;
  $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------------------------------------------------------------- Radar
function radarSVG(series, { size = 320, labels = true, fontSize = 0, pad = 45 } = {}) {
  const cx = size / 2, cy = size / 2, R = size * (labels ? 0.25 : 0.4);
  const pt = (factor, v) => {
    const a = (AXIS_DEG[factor] * Math.PI) / 180;
    const r = (R * v) / 3;
    return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  };
  let g = "";
  for (const ring of [1, 2, 3]) {
    const pts = FACTORS.map((f) => pt(f.id, ring).join(",")).join(" ");
    g += `<polygon points="${pts}" fill="none" stroke="#D9E2EE" stroke-width="1"/>`;
  }
  for (const f of FACTORS) {
    const [x, y] = pt(f.id, 3);
    g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#D9E2EE" stroke-width="1"/>`;
    if (labels) {
      const [lx, ly] = pt(f.id, 4.0);
      const anchor = lx < cx - 6 ? "end" : lx > cx + 6 ? "start" : "middle";
      g += `<text x="${lx}" y="${ly + 4}" text-anchor="${anchor}" font-size="${fontSize || Math.max(10, size * 0.045)}" font-family="Roboto,sans-serif" font-weight="500" fill="#244884">${SHORT[f.id]}</text>`;
    }
  }
  for (const s of series) {
    const pts = FACTORS.map((f) => pt(f.id, s.values[f.id]).join(",")).join(" ");
    g += `<polygon points="${pts}" fill="${s.fill ?? "none"}" fill-opacity="${s.fillOpacity ?? 0.18}" stroke="${s.color}" stroke-width="${s.width ?? 2.5}" ${s.dash ? 'stroke-dasharray="6 5"' : ""} stroke-linejoin="round"/>`;
    if (s.dots) {
      for (const f of FACTORS) {
        const [x, y] = pt(f.id, s.values[f.id]);
        g += `<circle cx="${x}" cy="${y}" r="3.5" fill="${s.color}"/>`;
      }
    }
  }
  return `<svg viewBox="${-pad} 0 ${size + pad * 2} ${size}" role="img" aria-label="${esc(series.map((s) => s.name).join(" and "))} on the five F.A.C.T. factors">${g}</svg>`;
}

function renderResults() {
  const top = state.ranked[0];
  const label = assetLabel(top.id);
  const covered = 5 - top.gaps.length;
  $("#res-title").textContent = `Your closest match: ${label}`;
  const gapNames = top.gaps.map((id) => FACTORS.find((f) => f.id === id).label.toLowerCase());
  $("#res-note").innerHTML = top.id === "currencies" ? `<div class="note warn"><b>${esc(FX_NOTE_TITLE)}.</b> ${esc(FX_NOTE)}</div>` : "";
  $("#res-copy").innerHTML = covered === 5
    ? `${esc(label)} covers all five factors the way you need them. That is a good place to begin exploring, so let us see how it has actually behaved.`
    : `${esc(label)} covers ${covered} of your 5 factors fully. The ${gapNames.length > 1 ? "areas" : "area"} to be mindful of: <b>${esc(gapNames.join(", "))}</b>. Every asset asks something of the investor, so it helps to see the trade-offs side by side.`;
  $("#res-radar").innerHTML = radarSVG([
    { name: "You", values: state.needs, color: "#C6006F", fill: "#C6006F", fillOpacity: 0.12, dash: true, dots: true },
    { name: label, values: RATINGS[top.id], color: COLORS[top.id], fill: COLORS[top.id], fillOpacity: 0.22, dots: true },
  ], { size: 340 });
  $("#res-legend").innerHTML =
    `<span><i style="border-color:#C6006F;border-top-style:dashed"></i>You</span><span><i style="border-color:${COLORS[top.id]}"></i>${esc(label)}</span>`;
  $("#fitlist").innerHTML = state.ranked.map((r, i) => `
    <div class="fitrow ${i === 0 ? "top" : ""}">
      <span class="nm">${esc(assetLabel(r.id))}</span>
      <span class="bar" aria-hidden="true"><i style="width:${r.fit}%"></i></span>
      <span class="pc">${r.fit}%</span>
    </div>`).join("");
}

function assetLabel(id) {
  return state.data?.assets.find((a) => a.id === id)?.label
    ?? CLASS_NAMES[id];
}


// ---------------------------------------------------------------- Learn section
// The learn guide and ratings table are written into the HTML at build time (see scripts/build-site.mjs).
// This fallback fills them when the unbuilt source page is opened.
function renderLearn() {
  if (!$("#learn-grid").children.length) $("#learn-grid").innerHTML = learnGridHTML();
  if (!$("#learn-table").children.length) $("#learn-table").innerHTML = learnTableHTML();
  if (!$("#classes .class-list").children.length) $("#classes .class-list").innerHTML = classesHTML();
  if (!$("#faq .faq").children.length) $("#faq .faq").innerHTML = faqHTML();
}
renderLearn();

// ---------------------------------------------------------------- Data and explorer
async function loadData() {
  const box = $("#data-state");
  try {
    const res = await fetch(CFG.dataUrl || "data/series.json");
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    if (!data.assets?.length || !data.fx || !data.asOf) throw new Error("incomplete");
    if (data.assets.some((x) => !x.classId)) throw new Error("old data shape");
    for (const x of data.assets) x.label = `${CLASS_NAMES[x.classId]} (${x.short})`;
    for (const c of CLASS_ORDER) state.pick[c] = data.assets.find((x) => x.classId === c)?.id;
    state.data = data;
    if (data.synthetic) $("#dev-banner").hidden = false;
    box.innerHTML = "";
    $("#explorer-ui").hidden = false;
    buildControls();
    renderExplorer();
    fillFooter();
  } catch {
    box.innerHTML = `<div class="empty"><h3>The data is not available right now</h3><p class="muted">We only show real market data, so please check back shortly.</p></div>`;
  }
}

function buildControls() {
  const chips = $("#chips");
  chips.innerHTML = CLASS_ORDER.map((id) => `
    <label class="chip" style="--c:${COLORS[id]}">
      <input type="checkbox" value="${id}" ${state.selected.includes(id) ? "checked" : ""}>
      <span>${esc(CLASS_NAMES[id])}</span>
    </label>`).join("");
  chips.querySelectorAll("input").forEach((inp) => inp.addEventListener("change", () => {
    const id = inp.value;
    if (inp.checked) {
      if (!state.unlocked && state.selected.length >= FREE_LIMIT) {
        inp.checked = false;
        openGate();
        return;
      }
      state.selected.push(id);
    } else {
      if (state.selected.length === 1) { inp.checked = true; return; } // keep at least one
      state.selected = state.selected.filter((x) => x !== id);
    }
    renderExplorer();
  }));

  const seg = (el, name, items, current, onChange) => {
    el.innerHTML = items.map(([val, text]) => `
      <label><input type="radio" name="${name}" value="${val}" ${String(val) === String(current) ? "checked" : ""}><span>${esc(text)}</span></label>`).join("");
    el.querySelectorAll("input").forEach((i) => i.addEventListener("change", () => { onChange(i.value); renderExplorer(); }));
  };
  seg($("#seg-win"), "win", WINDOWS.map((y) => [y, y === 1 ? "1 year" : `${y} years`]), state.years, (v) => (state.years = Number(v)));
  seg($("#seg-cur"), "cur", [["USD", "USD"], ["MYR", "MYR"]], state.currency, (v) => (state.currency = v));
  seg($("#seg-scale"), "scale", [["log", "Log"], ["linear", "Linear"]], state.scale, (v) => (state.scale = v));
}

function renderItems() {
  const box = $("#items");
  const rows = CLASS_ORDER.filter((c) => state.selected.includes(c)).map((c) => {
    const opts = state.data.assets.filter((x) => x.classId === c);
    const cur = opts.find((x) => x.id === state.pick[c]) || opts[0];
    return `<div class="item-row" style="--c:${COLORS[c]}">
      <span class="item-cls">${esc(CLASS_NAMES[c])}</span>
      <div class="seg" role="radiogroup" aria-label="${esc(CLASS_NAMES[c])} example">${opts.map((o) => `
        <label><input type="radio" name="pick-${c}" value="${esc(o.id)}" ${o.id === cur.id ? "checked" : ""}><span>${esc(o.short)}</span></label>`).join("")}</div>
      <p class="item-desc"><b>${esc(cur.name)}.</b> ${esc(cur.desc)}</p>
    </div>`;
  });

  $("#bond-note").innerHTML = bondsNoteHTML();
  // Re-rendering replaces the radio buttons, so give keyboard focus back to the one that had it.
  const active = document.activeElement;
  const refocus = active && box.contains(active) && active.name ? `input[name="${active.name}"][value="${active.value}"]` : null;
  box.innerHTML = `<span class="ctl-label">Example used for each class</span>` + rows.join("");
  if (refocus) box.querySelector(refocus)?.focus();
  box.querySelectorAll("input").forEach((i) => i.addEventListener("change", () => {
    state.pick[i.name.slice(5)] = i.value;
    renderExplorer();
  }));
}

function bondsNoteHTML() {
  return state.selected.includes("bonds") ? `
    <details class="edu-box">
      <summary>New to government bonds? Tap to read what they are</summary>
      <p>IEF, TLT and SHY are funds that hold bonds issued by the US government, called US Treasuries. Each fund's full name shows how long its bonds run before they are repaid: 1 to 3 years for SHY, 7 to 10 years for IEF, and 20 years or more for TLT. Longer bonds usually move more when interest rates change.</p>
      <p>Malaysia has its own government bonds. Malaysian Government Securities (MGS) are long-term bonds with maturities of 3 to 30 years, and Malaysian Government Investment Issues (MGII) are their Shariah-compliant counterpart. Both are issued by the Government of Malaysia through auctions run by Bank Negara Malaysia. They are not shown in this tool, which uses US bond funds because they trade publicly and have published price histories.</p>
      <p class="small">Official information: <a href="https://financialmarkets.bnm.gov.my/types-of-securities" target="_blank" rel="noopener">Bank Negara Malaysia Financial Markets Investor Portal</a> for MGS and MGII, and <a href="https://www.treasurydirect.gov" target="_blank" rel="noopener">TreasuryDirect</a> for US Treasury securities.</p>
    </details>` : "";
}

function syncChips() {
  document.querySelectorAll("#chips input").forEach((inp) => { inp.checked = state.selected.includes(inp.value); });
}

const curPrefix = () => (state.currency === "MYR" ? "RM" : "USD");
const pct = (x, d = 1) => `${x >= 0 ? "+" : "-"}${Math.abs(x * 100).toFixed(d)}%`;
const money = (x) => `${curPrefix()} ${Math.round(x).toLocaleString("en-US")}`;

function compute(ids, years) {
  const asOfIdx = ymToIndex(state.data.asOf);
  const items = [];
  const excluded = [];
  for (const id of ids) {
    const a = state.data.assets.find((x) => x.id === state.pick[id]);
    if (!a) continue;
    const series = returnsInCurrency(a, state.data.fx, state.currency);
    const slice = series && windowSlice(series, years, asOfIdx);
    if (!slice) { excluded.push(a); continue; }
    const g = growth(slice.r, 1000);
    items.push({ a, id, color: COLORS[id], slice, g, m: metrics(slice) });
  }
  return { items, excluded, asOfIdx };
}

function renderExplorer() {
  if (!state.data) return;
  syncChips();
  renderItems();
  const { items, excluded, asOfIdx } = compute(state.selected, state.years);

  // Notes
  const notes = [];
  const asOfDate = new Date(asOfIdx / 12 | 0, asOfIdx % 12, 1);
  const monthsOld = (new Date().getFullYear() - asOfDate.getFullYear()) * 12 + new Date().getMonth() - asOfDate.getMonth();
  if (monthsOld > 3) notes.push(`<div class="note warn">This data was last updated in ${esc(fmtIndex(asOfIdx))}. Figures may be out of date.</div>`);
  for (const a of excluded) {
    notes.push(`<div class="note">${esc(a.label)} is left out of the ${state.years} year view. In this data source its reliable history starts in ${esc(fmtYm(a.start))}.</div>`);
  }
  if (state.scale === "linear" && items.length >= 2) {
    const ends = items.map((it) => it.g.at(-1));
    if (Math.max(...ends) / Math.min(...ends) > 8) notes.push(`<div class="note">One asset grew far more than the other, so the lower line looks flat. Choose Show more detail, then Log, to compare them more easily.</div>`);
  }
  if (state.selected.includes("currencies")) notes.push(`<div class="note warn"><b>${esc(FX_NOTE_TITLE)}.</b> ${esc(FX_NOTE)}</div>`);
  if (!state.unlocked) notes.push(`<div class="note">Free view: up to ${FREE_LIMIT} asset classes at a time. <a href="#" data-open-gate>Unlock all five</a>.</div>`);
  $("#notes").innerHTML = notes.join("");

  const win = state.years === 1 ? "1 year" : `${state.years} years`;
  $("#chart-title").textContent = `Growth of ${curPrefix()} 1,000 over ${win}`;

  $("#read-hint").textContent = `Each line shows what ${money(1000)} would have grown to. A higher line means it grew more. The dips are the falls you would have had to sit through.`;
  if (!items.length) {
    $("#plain").innerHTML = "";
    $("#chart").innerHTML = `<p class="muted">Choose another time window to see these assets.</p>`;
    $("#stats").innerHTML = "";
    $("#insights").innerHTML = "";
    $("#chart-caption").textContent = "";
  } else {
    drawChart(items);
    $("#chart-caption").textContent = `${fmtIndex(items[0].slice.firstIdx - 1)} to ${fmtIndex(asOfIdx)}. Total returns for stocks and government bonds, price changes for the others. Dividends and interest are included where the asset pays them. Past performance is not indicative of future performance.`;
    drawPlain(items);
    drawStats(items);
    drawInsights(items);
  }
  // The shapes describe the asset classes themselves, so all five are always shown. Draw once, then only mark the selected ones.
  const pentas = $("#pentas");
  if (!pentas.children.length) {
    pentas.innerHTML = CLASS_ORDER.map((c) => `
    <div class="penta" data-c="${c}"><div class="nm" style="color:${COLORS[c]}">${esc(CLASS_NAMES[c])}</div>
    ${radarSVG([{ name: CLASS_NAMES[c], values: RATINGS[c], color: COLORS[c], fill: COLORS[c], fillOpacity: 0.25, dots: false }], { size: 220, labels: true, fontSize: 16, pad: 62 })}</div>`).join("");
  }
  pentas.querySelectorAll(".penta").forEach((el) => el.classList.toggle("on", state.selected.includes(el.dataset.c)));
  drawCorrelation();
  applyGateState();
}

// ---------------------------------------------------------------- Chart
function niceLinearTicks(min, max) {
  const span = max - min;
  const raw = span / 5;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) || pow * 10;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

function drawChart(items) {
  const narrow = ($("#chart-wrap").clientWidth || 800) < 560;
  const W = narrow ? 500 : 800, H = narrow ? 340 : 380, ml = narrow ? 52 : 66, mr = narrow ? 128 : 124, mt = 14, mb = 34;
  const n = items[0].g.length;
  const all = items.flatMap((it) => it.g);
  let lo = Math.min(...all), hi = Math.max(...all);
  const log = state.scale === "log";
  const f = log ? Math.log : (x) => x;
  lo = lo * (log ? 0.92 : 1) - (log ? 0 : (hi - lo) * 0.05);
  hi = hi * (log ? 1.08 : 1) + (log ? 0 : (hi - lo) * 0.05);
  if (!log && lo < 0) lo = 0;
  const x = (i) => ml + ((W - ml - mr) * i) / (n - 1);
  const y = (v) => mt + (H - mt - mb) * (1 - (f(v) - f(lo)) / (f(hi) - f(lo)));

  let ticks;
  if (log) {
    const cands = [];
    for (let p = 1; p <= 1e8; p *= 10) cands.push(p, p * 2, p * 5);
    ticks = cands.filter((v) => v >= lo && v <= hi);
    if (ticks.length > 8) ticks = ticks.filter((v) => !String(v).startsWith("2"));
    if (ticks.length > 8) ticks = ticks.filter((v) => !String(v).startsWith("5"));
    if (ticks.length < 2) ticks = [Math.round(lo), Math.round(hi)];
  } else {
    ticks = niceLinearTicks(lo, hi);
  }
  let svg = "";
  for (const t of ticks) {
    svg += `<line x1="${ml}" y1="${y(t)}" x2="${W - mr}" y2="${y(t)}" stroke="#E6EDF5"/>`;
    svg += `<text x="${ml - 8}" y="${y(t) + 4}" text-anchor="end" font-size="12" fill="#58595B" font-family="Roboto,sans-serif">${Math.round(t).toLocaleString("en-US")}</text>`;
  }
  // X axis labels
  const first = items[0].slice.firstIdx - 1;
  const span = n - 1;
  const xl = [];
  const addLabel = (i, text) => xl.push({ i, text });
  if (span <= 12) {
    for (let i = 0; i < n; i += 3) addLabel(i, fmtIndex(first + i));
    if (xl.at(-1).i !== span && span - xl.at(-1).i >= 2) addLabel(span, fmtIndex(first + span));
  } else {
    const yrs = Math.max(1, Math.round(span / 12 / 5));
    const pxPer = (W - ml - mr) / span;
    addLabel(0, fmtIndex(first));
    for (let i = 1; i < span; i++) {
      const idx = first + i;
      if (idx % 12 === 0 && ((idx / 12) | 0) % yrs === 0 && i * pxPer > 60 && (span - i) * pxPer > 60) addLabel(i, String((idx / 12) | 0));
    }
    addLabel(span, fmtIndex(first + span));
  }
  for (const l of xl) {
    const anchor = l.i === 0 ? "start" : l.i === span ? "end" : "middle";
    svg += `<text x="${x(l.i)}" y="${H - 10}" text-anchor="${anchor}" font-size="12" fill="#58595B" font-family="Roboto,sans-serif">${esc(l.text)}</text>`;
  }
  // Lines
  for (const it of items) {
    const d = it.g.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
    svg += `<path d="${d}" fill="none" stroke="${it.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  // End labels, nudged apart
  const labs = items.map((it) => ({ it, y: y(it.g.at(-1)) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < labs.length; i++) if (labs[i].y - labs[i - 1].y < 30) labs[i].y = labs[i - 1].y + 30;
  for (const l of labs) {
    svg += `<text x="${W - mr + 8}" y="${l.y - 2}" font-size="12" font-weight="700" fill="${l.it.color}" font-family="Montserrat,sans-serif">${esc(l.it.a.short)}</text>`;
    svg += `<text x="${W - mr + 8}" y="${l.y + 13}" font-size="12" fill="#1A1A1A" font-family="Roboto,sans-serif">${esc(money(l.it.g.at(-1)))}</text>`;
  }
  svg += `<line id="hv" x1="0" y1="${mt}" x2="0" y2="${H - mb}" stroke="#244884" stroke-opacity=".4" visibility="hidden"/>`;
  const desc = items.map((it) => `${it.a.label} grew to ${money(it.g.at(-1))}`).join(", ");
  $("#chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Line chart of growth of ${curPrefix()} 1,000. ${esc(desc)}.">${svg}</svg>`;

  // Hover
  const tip = $("#tip"), svgEl = $("#chart svg"), hv = $("#hv");
  let frame = 0, lastEv = null;
  const move = (ev) => {
    lastEv = ev;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(lastEv); });
  };
  const paint = (ev) => {
    const r = svgEl.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    let i = Math.round(((px - ml) / (W - ml - mr)) * (n - 1));
    i = Math.max(0, Math.min(n - 1, i));
    hv.setAttribute("x1", x(i)); hv.setAttribute("x2", x(i)); hv.setAttribute("visibility", "visible");
    tip.innerHTML = `<b>${esc(fmtIndex(first + i))}</b>` + items.map((it) =>
      `<div><span><i style="background:${it.color}"></i>${esc(it.a.label)}</span><span>${esc(money(it.g[i]))}</span></div>`).join("");
    tip.style.display = "block";
    const left = (x(i) / W) * r.width;
    tip.style.left = `${left > r.width * 0.6 ? left - tip.offsetWidth - 12 : left + 12}px`;
    tip.style.top = "8px";
  };
  svgEl.addEventListener("pointermove", move);
  svgEl.addEventListener("pointerleave", () => { tip.style.display = "none"; hv.setAttribute("visibility", "hidden"); });
}

// ---------------------------------------------------------------- Stats and insights
function drawPlain(items) {
  const win = state.years === 1 ? "1 year" : `${state.years} years`;
  $("#plain").innerHTML = items.map((it) => {
    const m = it.m;
    const fall = m.maxDD < 0
      ? `At its worst it fell ${Math.abs(m.maxDD * 100).toFixed(0)}% from its peak (${fmtIndex(m.ddPeakIdx)} to ${fmtIndex(m.ddTroughIdx)}).`
      : "It did not fall from a peak in this period.";
    const back = m.maxDD >= 0 ? "" : m.recovered ? ` It took ${m.recoveryMonths} months to climb back.` : " It has not yet climbed back to that earlier high.";
    return `<div class="plain-card" style="--c:${it.color}"><h4>${esc(it.a.label)}</h4>
      <p>${esc(money(1000))} grew to <span class="big">${esc(money(it.g.at(-1)))}</span> over ${win}, about ${(m.cagr * 100).toFixed(1)}% a year.</p>
      <p>${esc(fall + back)}</p></div>`;
  }).join("");
}

function drawStats(items) {
  const rows = [
    [`Growth of ${curPrefix()} 1,000`, (it) => money(it.g.at(-1))],
    ["Average yearly return", (it) => pct(it.m.cagr)],
    ["Biggest fall, peak to trough", (it) => (it.m.maxDD < 0 ? pct(it.m.maxDD) : "None")],
    ["Time to recover from it", (it) => (it.m.maxDD >= 0 ? "Not needed" : it.m.recovered ? `${it.m.recoveryMonths} months` : "Not yet")],
    ["Ups and downs (yearly volatility)", (it) => `${(it.m.vol * 100).toFixed(1)}%`],
    ["Best calendar year", (it) => (it.m.bestYear ? `${pct(it.m.bestYear.ret, 0)} (${it.m.bestYear.year})` : "n/a")],
    ["Worst calendar year", (it) => (it.m.worstYear ? `${pct(it.m.worstYear.ret, 0)} (${it.m.worstYear.year})` : "n/a")],
    ["Months with a gain", (it) => `${Math.round(it.m.positive * 100)}%`],
  ];
  const head = `<thead><tr><th scope="col"></th>${items.map((it) => `<th scope="col"><span class="sw" style="background:${it.color}"></span>${esc(it.a.label)}</th>`).join("")}</tr></thead>`;
  const body = rows.map(([lab, fn]) => `<tr><th scope="row">${esc(lab)}</th>${items.map((it) => {
    const v = fn(it);
    return `<td class="${v.startsWith("-") ? "neg" : ""}">${esc(v)}</td>`;
  }).join("")}</tr>`).join("");
  $("#stats").innerHTML = head + `<tbody>${body}</tbody>`;
}

function drawInsights(items) {
  const out = [];
  const label = (it) => it.a.label;
  const rideSorted = [...items].sort((a, b) => a.m.maxDD - b.m.maxDD);
  if (items.length >= 2) {
    const worst = rideSorted[0], calm = rideSorted.at(-1);
    out.push(`${label(worst)} had the roughest ride, falling ${Math.abs(worst.m.maxDD * 100).toFixed(0)}% from ${fmtIndex(worst.m.ddPeakIdx)} to ${fmtIndex(worst.m.ddTroughIdx)}. ${label(calm)} had the smoothest, with a biggest fall of ${calm.m.maxDD < 0 ? Math.abs(calm.m.maxDD * 100).toFixed(0) + "%" : "none"}.`);
  } else if (items[0].m.maxDD < 0) {
    const it = items[0];
    out.push(`${label(it)} fell ${Math.abs(it.m.maxDD * 100).toFixed(0)}% from ${fmtIndex(it.m.ddPeakIdx)} to ${fmtIndex(it.m.ddTroughIdx)}.`);
  }
  for (const it of items) {
    if (it.m.maxDD < 0) {
      out.push(it.m.recovered
        ? `After its biggest fall, ${label(it)} took ${it.m.recoveryMonths} months to climb back to its previous high.`
        : `${label(it)} has not yet returned to the high it reached before its biggest fall.`);
    }
  }
  const swing = [...items].filter((it) => it.m.bestYear && it.m.worstYear)
    .sort((a, b) => (b.m.bestYear.ret - b.m.worstYear.ret) - (a.m.bestYear.ret - a.m.worstYear.ret))[0];
  if (swing) out.push(`The widest swing between years: ${label(swing)} had a best year of ${pct(swing.m.bestYear.ret, 0)} (${swing.m.bestYear.year}) and a worst year of ${pct(swing.m.worstYear.ret, 0)} (${swing.m.worstYear.year}).`);
  out.push(`Higher average returns came with bigger swings in some assets, but not all. This is why the F.A.C.T. factors look at risk, complexity and experience alongside returns.`);
  $("#insights").innerHTML = out.slice(0, 5).map((t) => `<div class="insight"><p>${esc(t)}</p></div>`).join("");
}

function drawCorrelation() {
  const { items } = compute(CLASS_ORDER, state.years);
  const box = $("#corr");
  if (items.length < 2) { box.innerHTML = `<p class="muted">Not enough shared history in this window.</p>`; return; }
  const cols = items.length + 1;
  let html = `<div class="corr" style="grid-template-columns:repeat(${cols}, minmax(64px,1fr))"><div class="cell hd"></div>${items.map((it) => `<div class="cell hd">${esc(it.a.label)}</div>`).join("")}`;
  for (const a of items) {
    html += `<div class="cell hd" style="text-align:left">${esc(a.a.label)}</div>`;
    for (const b of items) {
      const c = a === b ? 1 : correlation(a.slice.r, b.slice.r);
      const alpha = c === null ? 0 : Math.abs(c);
      const bg = c === null ? "#F5F8FC" : c >= 0 ? `rgba(0,121,193,${0.1 + alpha * 0.6})` : `rgba(198,0,111,${0.1 + alpha * 0.6})`;
      html += `<div class="cell" style="background:${bg}">${c === null ? "n/a" : c.toFixed(2)}</div>`;
    }
  }
  box.innerHTML = html + `</div>`;
}

// ---------------------------------------------------------------- Gate
const dlg = $("#gate");
function openGate() {
  if (state.unlocked) return;
  window.dataLayer?.push({ event: "fact_gate_open" });
  $("#g-err").textContent = "";
  if (typeof dlg.showModal === "function") dlg.showModal(); else dlg.setAttribute("open", "");
  $("#g-name").focus();
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-open-gate]");
  if (t) { e.preventDefault(); openGate(); }
});
$("#g-cancel").onclick = () => dlg.close();

$("#gate-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const firstName = f.firstName.value.trim();
  const email = f.email.value.trim();
  const err = $("#g-err");
  if (!firstName) { err.textContent = "Please enter your first name."; return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = "Please enter a valid email address."; return; }
  if (!$("#g-consent").checked) { err.textContent = "Please tick the box so we can send you the toolkit."; return; }
  const btn = $("#g-submit");
  btn.disabled = true; err.textContent = "";
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000);
    const res = await fetch(CFG.leadEndpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
      body: JSON.stringify({ firstName, email, company: f.company.value, topMatch: state.ranked?.[0]?.id ?? null }),
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(String(res.status));
    state.unlocked = true;
    store.set("fact_unlocked_v1", "1");
    dlg.close();
    f.reset();
    window.dataLayer?.push({ event: "fact_unlock" });
    renderExplorer();
    showThanks(firstName);
  } catch {
    err.textContent = "Something went wrong on our side. Please try again in a moment.";
  } finally {
    btn.disabled = false;
  }
});

function showThanks(name) {
  const links = [];
  if (CFG.toolkitUrl) links.push(`<a class="btn btn-light" href="${esc(CFG.toolkitUrl)}" target="_blank" rel="noopener">Download the F.A.C.T. Toolkit</a>`);
  if (CFG.webinarUrl) links.push(`<a class="btn btn-light" href="${esc(CFG.webinarUrl)}" target="_blank" rel="noopener">Register for the webinar</a>`);
  $("#thanks").innerHTML = `<div class="thanks"><h3>Thank you, ${esc(name)}</h3>
    <p>Everything is now unlocked: all five asset classes, the five factors guide, the F.A.C.T. shapes and the correlation view.${CFG.toolkitByEmail ? " We have also sent the F.A.C.T. Toolkit to your inbox." : ""}</p>
    <p class="thanks-invite"><strong>Next step: Global Investing and Trading Made Simple webinar.</strong> Join us to learn how to approach the stock market as an investor or a trader, with a clear structure and sound risk management. Education only, not financial advice.</p>${links.join("")}</div>`;
  $("#thanks").scrollIntoView({ behavior: "smooth", block: "center" });
}

function applyGateState() {
  $("#corr-box").classList.toggle("locked", !state.unlocked);
  $("#corr-veil").hidden = state.unlocked;
  for (const id of ["learn", "pentas"]) {
    $(`#${id}-box`).classList.toggle("locked", !state.unlocked);
    $(`#${id}-veil`).hidden = state.unlocked;
  }
  for (const sel of ["#learn-box > .card", "#pentas", "#corr"]) $(sel).inert = !state.unlocked;
  $("#print-btn").hidden = !state.unlocked;
}
$("#print-btn").onclick = () => window.print();
$("#detail-btn").onclick = () => {
  state.detail = !state.detail;
  document.body.classList.toggle("detail", state.detail);
  $("#detail-btn").textContent = state.detail ? "Keep it simple" : "Show more detail";
  $("#detail-btn").setAttribute("aria-expanded", String(state.detail));
};

// ---------------------------------------------------------------- Footer
function fillFooter() {
  const d = state.data;
  const imputed = d.assets.flatMap((a) => (a.imputedDividends || []).map((m) => `${a.label} (${fmtYm(m)})`));
  $("#method").innerHTML = esc(
    "Each asset class is shown through a few investable examples: " + CLASS_ORDER.map((c) => `${CLASS_NAMES[c]}: ` + d.assets.filter((x) => x.classId === c).map((x) => x.name).join(", ")).join("; ") + ". " +
    "Returns are monthly. For stocks and government bonds we add the dividends and interest paid each month, assuming they are reinvested at the month-end price. For currencies, virtual assets, gold and silver we use price changes only. Currencies are shown as the value of the foreign currency in US dollars. " +
    "Yearly volatility is the standard deviation of monthly returns multiplied by the square root of 12. The biggest fall is measured on month-end values, so falls inside a month are not captured. " +
    "Calendar years are shown only when the whole year sits inside the chosen window. The MYR view converts each month using the month-end USD/MYR rate. " +
    (imputed.length ? `A few dividend payments were missing from the source and were filled with the average of the payments either side: ${imputed.join(", ")}. ` : "") +
    "Where the source's dividend history had longer gaps, we start the history after the gap rather than guess.");
  $("#fx-note-foot").innerHTML = `<b>${esc(FX_NOTE_TITLE)}.</b> ${esc(FX_NOTE)}`;
  $("#source-line").textContent = `Data: ${d.source}. Latest complete month: ${fmtYm(d.asOf)}. Updated ${new Date(d.generated).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.`;
}

// ---------------------------------------------------------------- Boot
$("#retake").addEventListener("click", (e) => {
  e.preventDefault();
  state.quizI = 0; state.answers = [];
  renderQuiz();
  $("#quiz").hidden = false;
  $("#quiz").scrollIntoView({ behavior: "smooth", block: "start" });
});
$("#start-btn").addEventListener("click", () => window.dataLayer?.push({ event: "fact_quiz_start" }));
renderQuiz();
loadData();
let wasNarrow = null, resizeTimer = 0;
new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const narrow = $("#chart-wrap").clientWidth < 560;
    if (wasNarrow !== null && narrow !== wasNarrow && state.data) renderExplorer();
    wasNarrow = narrow;
  }, 150);
}).observe($("#chart-wrap"));

// Used only by scripts/build-preview.py, which sets this flag to switch between the locked and unlocked views.
if (window.__FACT_PREVIEW__) window.__setLock = (u) => { state.unlocked = u; renderExplorer(); if (u) showThanks("there"); else $("#thanks").innerHTML = ""; };
