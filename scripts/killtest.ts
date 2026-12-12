// K0b kill test K1–K3 (+ the level-shift list K5 checks against the split calendar) on data/raw/.
// Counts only: no weekend return, no beta, no kappa is computed here (the rule is frozen in RULE.md before any outcome statistic).
// Writes docs/receipts/killtest.json + docs/receipts/killtest.md. Usage: tsx scripts/killtest.ts
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { TICKERS, type Ticker } from "../lib/tickers.ts";
import { weekendsBetween, type Weekend } from "../lib/calendar.ts";
import { stitch, priceAt, DEFAULT_PARAMS, HOUR, type RawPool, type Stitched, type StitchParams } from "../lib/stitch.ts";

const RAW = "data/raw";
const NOW = Math.floor(Date.now() / 1000);
const STALE_MIN = 180; // stale carry ≤ 3 h
const BETA_LOOKBACK = 13, BETA_MAX_LOOKBACK = 20, BETA_MIN_WINDOWS = 80, AC_MIN_WEEKENDS = 13, LADDER_STEPS = 2;
const BAR_EVALUABLE = 40, BAR_TICKERS = 5, K2_MAX_EXCLUDED = 0.15;

const loadPools = (t: string): RawPool[] =>
  existsSync(`${RAW}/ohlcv/${t}`) ? readdirSync(`${RAW}/ohlcv/${t}`).map((f) => JSON.parse(readFileSync(`${RAW}/ohlcv/${t}/${f}`, "utf8"))) : [];

// SOL(t) = the last market_chart/range point at or before t.
const solPts: [number, number][] = JSON.parse(readFileSync(`${RAW}/sol.json`, "utf8")).prices.map(([ms, p]: number[]) => [ms / 1000, p]);
function lastAtOrBefore(pts: [number, number][], t: number): [number, number] | null {
  let lo = 0, hi = pts.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m][0] <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans < 0 ? null : pts[ans];
}
const solAt = (t: number) => { const p = lastAtOrBefore(solPts, t); return p && t - p[0] <= STALE_MIN * 60 ? p : null; };

const median = (xs: number[]) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (xs: number[], q: number) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const r1 = (x: number) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);
const iso = (s: number) => new Date(s * 1000).toISOString().slice(0, 16) + "Z";

// Completed weekends (O + ladder in the past), first Sunday after the xStocks launch (30 Jun 2025).
const ALL_WEEKENDS = weekendsBetween("2025-06-29", new Date(NOW * 1000).toISOString().slice(0, 10)).filter((w) => w.O + LADDER_STEPS * HOUR < NOW);

interface WeekendStage { id: string; status: "pre-data" | "usable" | "excluded"; reason?: string; oUsed?: number; substituted?: boolean; windows: number; betaOk: boolean; row: boolean; evaluable: boolean }

const straddles = (s: Stitched, a: number, b: number) => s.levelShifts.some((t) => t > a && t <= b);

function stage(s: Stitched): WeekendStage[] {
  const firstTs = s.rows[0]?.[0] ?? Infinity;
  const st: WeekendStage[] = ALL_WEEKENDS.map((w) => {
    // windows: both ends priced (ticker and SOL, stale ≤ 3 h) and no level shift inside
    const windows = w.windows.filter(([a, b]) => priceAt(s, a, STALE_MIN) && priceAt(s, b, STALE_MIN) && solAt(a) && solAt(b) && !straddles(s, a, b)).length;
    if (w.F < firstTs) return { id: w.id, status: "pre-data", windows, betaOk: false, row: false, evaluable: false };
    const reasons: string[] = [];
    if (!priceAt(s, w.F, STALE_MIN)) reasons.push("stale-F");
    if (!priceAt(s, w.A, STALE_MIN)) reasons.push("stale-A");
    if (!solAt(w.F) || !solAt(w.A)) reasons.push("sol-missing");
    let oUsed: number | undefined;
    for (let k = 0; k <= LADDER_STEPS; k++) if (priceAt(s, w.O + k * HOUR, STALE_MIN)) { oUsed = w.O + k * HOUR; break; }
    if (oUsed === undefined) reasons.push("stale-O");
    if (straddles(s, w.F, (oUsed ?? w.O) + LADDER_STEPS * HOUR)) reasons.push("level-shift");
    return reasons.length
      ? { id: w.id, status: "excluded", reason: reasons.join("+"), windows, betaOk: false, row: false, evaluable: false }
      : { id: w.id, status: "usable", oUsed, substituted: oUsed !== w.O, windows, betaOk: false, row: false, evaluable: false };
  });
  // β_dark: ≥ 80 valid windows in the trailing 13 weekends strictly before w (extend one weekend at a time to ≤ 20)
  st.forEach((x, i) => {
    let n = 0;
    for (let k = 1; k <= BETA_MAX_LOOKBACK && i - k >= 0; k++) {
      n += st[i - k].windows;
      if (k >= BETA_LOOKBACK && n >= BETA_MIN_WINDOWS) break;
    }
    x.betaOk = n >= BETA_MIN_WINDOWS;
    x.row = x.status === "usable" && x.betaOk;
  });
  return st;
}

/** Evaluable = a row, with rows from ≥ 13 earlier weekends pooled across the ticker set, and ≥ 2 earlier rows of its own (σ_k). */
function markEvaluable(stages: Record<string, WeekendStage[]>) {
  const tick = Object.keys(stages);
  ALL_WEEKENDS.forEach((_, i) => {
    let earlierRowWeekends = 0;
    for (let j = 0; j < i; j++) if (tick.some((t) => stages[t][j].row)) earlierRowWeekends++;
    for (const t of tick) {
      const own = stages[t].slice(0, i).filter((x) => x.row).length;
      stages[t][i].evaluable = stages[t][i].row && earlierRowWeekends >= AC_MIN_WEEKENDS && own >= 2;
    }
  });
}

function k1Count(params: StitchParams, tickers: Ticker[]) {
  const series: Record<string, Stitched> = {};
  const stages: Record<string, WeekendStage[]> = {};
  for (const t of tickers) { series[t] = stitch(loadPools(t), params, NOW); stages[t] = stage(series[t]); }
  markEvaluable(stages);
  const per: Record<string, any> = {};
  for (const t of tickers) {
    const st = stages[t];
    const inRange = st.filter((x) => x.status !== "pre-data");
    const ex = inRange.filter((x) => x.status === "excluded");
    const reasons: Record<string, number> = {};
    for (const x of ex) reasons[x.reason!] = (reasons[x.reason!] ?? 0) + 1;
    const ev = st.filter((x) => x.evaluable);
    per[t] = {
      weekendsInRange: inRange.length, usable: inRange.length - ex.length, rows: st.filter((x) => x.row).length, evaluable: ev.length,
      firstEvaluable: ev[0]?.id ?? null, excluded: ex.length, excludedShare: inRange.length ? +(ex.length / inRange.length).toFixed(4) : null, reasons,
      outcomeSubstituted: st.filter((x) => x.substituted).length, levelShifts: series[t].levelShifts.map(iso),
      pools: series[t].pools.length, rejected: series[t].rejected, counts: series[t].counts,
    };
  }
  return { series, stages, per };
}

const SIX: Ticker[] = ["SPYx", "QQQx", "NVDAx", "TSLAx", "AAPLx", "CRCLx"];
const out: any = { ranAt: new Date().toISOString(), weekends: { completed: ALL_WEEKENDS.length, first: ALL_WEEKENDS[0].id, last: ALL_WEEKENDS.at(-1)!.id }, constants: { STALE_MIN, BETA_LOOKBACK, BETA_MAX_LOOKBACK, BETA_MIN_WINDOWS, AC_MIN_WEEKENDS, LADDER_STEPS, ...DEFAULT_PARAMS } };

// ---------- K1 on the primary series (headline) ----------
let set = [...SIX];
let k1 = k1Count(DEFAULT_PARAMS, set);
let passing = set.filter((t) => k1.per[t].evaluable >= BAR_EVALUABLE);
out.k1 = { tickerSet: set, per: k1.per, passing, swappedInMSTRx: false };
const pass1 = { tickerSet: [...set], per: k1.per, passing: [...passing] };
if (passing.length < BAR_TICKERS) {
  const worst = set.filter((t) => !passing.includes(t)).sort((a, b) => k1.per[a].evaluable - k1.per[b].evaluable)[0];
  set = [...set.filter((t) => t !== worst), "MSTRx"];
  k1 = k1Count(DEFAULT_PARAMS, set);
  passing = set.filter((t) => k1.per[t].evaluable >= BAR_EVALUABLE);
  out.k1 = { tickerSet: set, per: k1.per, passing, swappedInMSTRx: true, swappedOut: worst, pass1 };
}
out.k1.verdict = passing.length >= BAR_TICKERS ? "PASS" : "KILL";

// F/A/O freshness and pool depth (primary series, usable weekends)
for (const t of set) {
  const s = k1.series[t];
  const st = k1.stages[t];
  let fresh = 0, total = 0, faMulti = 0, faTotal = 0;
  ALL_WEEKENDS.forEach((w, i) => {
    if (st[i].status !== "usable") return;
    for (const ts of [w.F, w.A, st[i].oUsed!]) { total++; if (s.byTs.get(ts)![4] === 0) fresh++; }
    for (const ts of [w.F, w.A]) { faTotal++; if (s.byTs.get(ts)![5] >= 2) faMulti++; }
  });
  Object.assign(out.k1.per[t], { freshShareFAO: +(fresh / total).toFixed(3), faMultiPoolShare: +(faMulti / faTotal).toFixed(3) });
}

// Weekend volume share by quote asset (all admitted pools incl. SOL-quoted, F → O hours)
for (const t of [...SIX, "MSTRx"] as Ticker[]) {
  const vol: Record<string, number> = { USDC: 0, USDT: 0, SOL: 0 };
  for (const p of loadPools(t)) {
    if (p.quote === "OTHER" || p.reserveUsd < DEFAULT_PARAMS.minReserveUsd) continue;
    for (const c of p.ohlcv) {
      const end = c[0] + HOUR;
      if (ALL_WEEKENDS.some((w) => end > w.F && end <= w.O)) vol[p.quote] += c[5];
    }
  }
  const tot = vol.USDC + vol.USDT + vol.SOL;
  (out.volumeShareByQuote ??= {})[t] = Object.fromEntries(Object.entries(vol).map(([k, v]) => [k, +(v / tot).toFixed(3)]));
}

// Diagnostics (labelled, not the headline): no reserve gate; SOL-quoted pools included (robustness series)
const SEVEN: Ticker[] = [...SIX, "MSTRx"];
const diag = (p: StitchParams) => { const r = k1Count(p, SEVEN); return Object.fromEntries(SEVEN.map((t) => [t, { inRange: r.per[t].weekendsInRange, usable: r.per[t].usable, evaluable: r.per[t].evaluable, excludedShare: r.per[t].excludedShare, pools: r.per[t].pools }])); };
out.k1Diagnostics = {
  noReserveGate: diag({ ...DEFAULT_PARAMS, minReserveUsd: 0 }),
  allSeriesInclSol: diag({ ...DEFAULT_PARAMS, series: "all" }),
};

// ---------- K2: data-quality exclusion rate ----------
out.k2 = { per: Object.fromEntries(set.map((t) => [t, { excludedShare: out.k1.per[t].excludedShare, reasons: out.k1.per[t].reasons }])) };
out.k2.tickersAtOrUnder15pct = set.filter((t) => out.k1.per[t].excludedShare <= K2_MAX_EXCLUDED);
out.k2.verdict = out.k2.tickersAtOrUnder15pct.length >= BAR_TICKERS ? "PASS" : "KILL";

// ---------- K3: consistency vs the xStock coin's own series and the rwas aggregate, at F / A / O ----------
out.k3 = {};
for (const t of set) {
  const s = k1.series[t];
  const st = k1.stages[t];
  const coinF = `${RAW}/coin/${t}.json`, rwaF = `${RAW}/rwa/${t}.json`;
  const coin: [number, number][] = existsSync(coinF) ? JSON.parse(readFileSync(coinF, "utf8")).prices.map(([ms, p]: number[]) => [ms / 1000, p]) : [];
  const rwa: [number, number][] = existsSync(rwaF) ? (JSON.parse(readFileSync(rwaF, "utf8")).tokenized_prices ?? []).map(([ms, p]: number[]) => [ms / 1000, p]) : [];
  const dev: Record<string, number[]> = { F: [], A: [], O: [] }, devR: Record<string, number[]> = { F: [], A: [], O: [] };
  const disp: Record<string, number[]> = { F: [], A: [], O: [] }, nP: Record<string, number[]> = { F: [], A: [], O: [] };
  const noise90: number[] = [];
  ALL_WEEKENDS.forEach((w, i) => {
    if (st[i].status !== "usable") return;
    for (const [k, ts] of [["F", w.F], ["A", w.A], ["O", st[i].oUsed!]] as [string, number][]) {
      const row = s.byTs.get(ts)!;
      const c = lastAtOrBefore(coin, ts);
      if (c && ts - c[0] <= 2 * HOUR) dev[k].push(Math.abs(Math.log(row[1] / c[1])) * 1e4);
      const r = lastAtOrBefore(rwa, ts);
      if (r && ts - r[0] <= 2 * HOUR) devR[k].push(Math.abs(Math.log(row[1] / r[1])) * 1e4);
      nP[k].push(row[5]);
      if (row[5] >= 2) disp[k].push(row[3]);
      if (k !== "O" && row[3] >= 0 && ts > NOW - 90 * 86400) noise90.push(row[3]);
    }
  });
  const sum = (o: Record<string, number[]>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { n: v.length, median: r1(median(v)), p90: r1(pct(v, 0.9)) }]));
  const medNoise = median(noise90);
  out.k3[t] = {
    vsXstockCoin: sum(dev), vsRwaAggregateDifferentInstrument: sum(devR), crossPoolDispersionBps: sum(disp),
    activePools: Object.fromEntries(Object.entries(nP).map(([k, v]) => [k, median(v)])),
    floorKProvisionalBps: { medianNoiseFA90d: r1(medNoise), n: noise90.length, floorK: r1(Math.max(20, 2 * medNoise)), note: "frozen in RULE.md at P1b, not here" },
    medianDevOver100bps: ["F", "A", "O"].filter((k) => median(dev[k]) > 100),
  };
}

writeFileSync("docs/receipts/killtest.json", JSON.stringify(out, null, 1));

// ---------- Markdown receipt ----------
const L: string[] = [];
L.push(`# Kill test K1–K3 — ${out.ranAt}`, "", `Completed weekends ${out.weekends.first} → ${out.weekends.last} (${out.weekends.completed}). Primary series = USDC/USDT-quoted pools. Counts only: no return, beta or kappa computed.`, "");
L.push(`## K1 — evaluable weekends per ticker (bar: ≥ ${BAR_EVALUABLE} for ≥ ${BAR_TICKERS} tickers) → **${out.k1.verdict}**`, "");
L.push("| Ticker | in range | usable | rows (β ok) | evaluable | first evaluable | O substituted | fresh F/A/O | F/A ≥2 pools | pools |", "|---|---|---|---|---|---|---|---|---|---|");
for (const t of set) { const p = out.k1.per[t]; L.push(`| ${t} | ${p.weekendsInRange} | ${p.usable} | ${p.rows} | ${p.evaluable} | ${p.firstEvaluable} | ${p.outcomeSubstituted} | ${p.freshShareFAO} | ${p.faMultiPoolShare} | ${p.pools} |`); }
if (out.k1.pass1) {
  L.push("", "Pass 1 (the six named tickers, before the MSTRx swap):", "", "| Ticker | in range | usable | rows | evaluable |", "|---|---|---|---|---|");
  for (const t of out.k1.pass1.tickerSet) { const p = out.k1.pass1.per[t]; L.push(`| ${t} | ${p.weekendsInRange} | ${p.usable} | ${p.rows} | ${p.evaluable} |`); }
}
L.push("", `MSTRx swapped in: ${out.k1.swappedInMSTRx}${out.k1.swappedOut ? ` (out: ${out.k1.swappedOut})` : ""}. Passing: ${passing.join(", ")}.`, "");
L.push(`## K2 — excluded share (bar: ≤ 15%) → **${out.k2.verdict}**`, "", "| Ticker | excluded | reasons |", "|---|---|---|");
for (const t of set) L.push(`| ${t} | ${(out.k1.per[t].excludedShare * 100).toFixed(1)}% | ${JSON.stringify(out.k1.per[t].reasons)} |`);
L.push("", "## K3 — |ln(stitched / reference)| in bps at F / A / O (report-only)", "", "| Ticker | vs xStock coin median F/A/O | p90 F/A/O | vs rwas aggregate (90 d, different instrument) median F/A/O | cross-pool dispersion median F/A/O | active pools F/A/O | floor_k provisional |", "|---|---|---|---|---|---|---|");
for (const t of set) { const k = out.k3[t]; const f = (o: any, m: string) => ["F", "A", "O"].map((x) => o[x][m]).join(" / "); L.push(`| ${t} | ${f(k.vsXstockCoin, "median")} | ${f(k.vsXstockCoin, "p90")} | ${f(k.vsRwaAggregateDifferentInstrument, "median")} | ${f(k.crossPoolDispersionBps, "median")} | ${["F", "A", "O"].map((x) => k.activePools[x]).join(" / ")} | ${k.floorKProvisionalBps.floorK} |`); }
L.push("", "## Weekend volume share by quote asset (F → O hours, pools ≥ $20k reserve)", "", "| Ticker | USDC | USDT | SOL |", "|---|---|---|---|");
for (const [t, v] of Object.entries<any>(out.volumeShareByQuote)) L.push(`| ${t} | ${v.USDC} | ${v.USDT} | ${v.SOL} |`);
L.push("", "## Level shifts fired by the gate (K5 cross-check against the split calendar)", "");
for (const t of set) L.push(`- ${t}: ${out.k1.per[t].levelShifts.length ? out.k1.per[t].levelShifts.join(", ") : "none"}`);
L.push("", "## Diagnostics (labelled; not the headline; all seven tickers pooled)", "", "| Ticker | no reserve gate: in range / evaluable / pools | SOL-quoted pools included: in range / evaluable / pools |", "|---|---|---|");
for (const t of SEVEN) { const a = out.k1Diagnostics.noReserveGate[t], b = out.k1Diagnostics.allSeriesInclSol[t]; L.push(`| ${t} | ${a.inRange} / ${a.evaluable} / ${a.pools} | ${b.inRange} / ${b.evaluable} / ${b.pools} |`); }
writeFileSync("docs/receipts/killtest.md", L.join("\n") + "\n");
console.log(L.join("\n"));
