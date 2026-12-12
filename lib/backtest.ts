// E1b: the walk-forward backtest of the frozen rule (RULE.md v1). Pure: fixture in, every published number out.
// scripts/backtest.ts writes the result to data/backtest.json; scripts/verify_offline.ts recomputes it from the same fixture with no
// network and diffs it number by number. The calls come from lib/rule.ts runRule(), the ONE implementation the live seal also runs.
import { gzipSync, gunzipSync } from "node:zlib";
import { HOUR, type RawPool, type Stitched } from "./stitch.ts";
import { nyOffsetSec, weekendsThrough, isSession, sessionOpen, ymd, type Weekend } from "./calendar.ts";
import { runRule, snapBps, type WeekendCall } from "./rule.ts";
import { makeProvider } from "./rawstore.ts";
import { callSide, rowAt, solAt, straddles, type SolPts } from "./quality.ts";
import { stitchParams, type LoadedRule, type RuleConstants } from "./ruleConstants.ts";
import { clusterBootstrap, mean, median, olsOrigin, percentileCI, quantile, sd, wls, wlsOrigin2 } from "./stats.ts";
import { sha256Hex } from "./canonical.ts";
import type { Ticker } from "./tickers.ts";

// ---------------------------------------------------------------- fixture

/**
 * The backtest's whole input, committed as data/fixtures/backtest/inputs.json.gz: every candle (label + 1 h ≤ cutoff) of every pool that
 * can enter either series (quote in robustnessQuotes, reserve ≥ the gate), SOL/USD ≤ cutoff, and each xStock coin's own CoinGecko series ≤
 * cutoff (the measurement-noise reference at O). cutoff = the last block's outcome ladder end + 1 h, so every outcome is final.
 */
export interface BacktestFixture {
  v: 1; ruleHash: string; lastBlock: string; cutoff: number; cutAtUtc: string;
  pools: Record<string, RawPool[]>;
  sol: SolPts;
  coin: Record<string, [number, number][]>; // [tsSec, usd]
}

export function cutFixture(rule: LoadedRule, lastBlock: string, raw: Map<Ticker, RawPool[]>, sol: SolPts, coin: Map<Ticker, [number, number][]>, cutAtUtc: string): BacktestFixture {
  const c = rule.constants;
  const w = weekendsThrough(lastBlock).at(-1)!;
  const cutoff = w.O + (c.outcome.ladderSteps + 1) * HOUR;
  const pools: Record<string, RawPool[]> = {}, co: Record<string, [number, number][]> = {};
  for (const t of c.tickers) {
    pools[t] = (raw.get(t) ?? [])
      .filter((p) => c.pools.robustnessQuotes.includes(p.quote) && p.reserveUsd >= c.pools.minReserveUsd)
      .map((p) => ({ addr: p.addr, quote: p.quote, side: p.side, reserveUsd: p.reserveUsd, dex: p.dex, createdAt: p.createdAt, ohlcv: p.ohlcv.filter((k) => k[0] + HOUR <= cutoff) }))
      .sort((a, b) => (a.addr < b.addr ? -1 : 1));
    co[t] = (coin.get(t) ?? []).filter(([ts]) => ts <= cutoff);
  }
  return { v: 1, ruleHash: rule.sha256, lastBlock, cutoff, cutAtUtc, pools, sol: sol.filter(([t]) => t <= cutoff), coin: co };
}

export function fixtureBytes(f: BacktestFixture) {
  const json = JSON.stringify(f);
  return { sha256: sha256Hex(json), gz: gzipSync(Buffer.from(json, "utf8"), { level: 9 }) };
}
export function readFixtureGz(buf: Buffer): { fx: BacktestFixture; sha256: string } {
  const json = gunzipSync(buf).toString("utf8");
  return { fx: JSON.parse(json), sha256: sha256Hex(json) };
}

// ---------------------------------------------------------------- rows

export interface EvalRow {
  block: string; i: number; ticker: Ticker; season: "EST" | "EDT"; holidayMonday: boolean;
  pF: number; pA: number; pO: number; oUsedUtc: string; substituted: boolean; fresh: boolean;
  rBps: number; rSolBps: number; beta: number; sBps: number; restBps: number; S: number;
  model: number; status: "call" | "abstain"; shat: number | null; deployed: number; lo: number | null; hi: number | null; floorBps: number;
  ahat: number; chat: number; b2hat: number; b1: number; b2: number;
}

export interface Exclusion { block: string; ticker: Ticker; category: "pre-data" | "warm-up" | "data-quality" | "outcome-unavailable"; reason: string }

const DATA_QUALITY = ["stale-F", "stale-A", "sol-missing", "level-shift"];
const iso = (s: number) => new Date(s * 1000).toISOString().replace(".000Z", "Z");

function categorise(reason: string): Exclusion["category"] {
  const parts = reason.split("+");
  if (parts.some((p) => DATA_QUALITY.includes(p))) return "data-quality";
  if (parts.includes("pre-data")) return "pre-data";
  return "warm-up";
}

export interface SeriesRun {
  series: "primary" | "all";
  weekends: Weekend[];
  calls: WeekendCall[];
  rows: EvalRow[];
  exclusions: Exclusion[];
  provider: (t: Ticker, until: number) => Stitched;
}

/** Walk the frozen rule forward over every weekend through the fixture's last block, then score each call or abstention. */
export function runSeries(rule: LoadedRule, fx: BacktestFixture, series: "primary" | "all"): SeriesRun {
  const c = rule.constants;
  const weekends = weekendsThrough(fx.lastBlock);
  const raw = new Map(Object.entries(fx.pools) as [Ticker, RawPool[]][]);
  const provider = makeProvider(raw, stitchParams(c, series));
  const calls = runRule({ rule, weekends, sol: fx.sol, series: provider });
  const rows: EvalRow[] = [], exclusions: Exclusion[] = [];
  calls.forEach((wc, i) => {
    const w = weekends[i];
    for (const it of wc.items) {
      if (it.status === "no-call") { exclusions.push({ block: w.id, ticker: it.ticker, category: categorise(it.reason ?? ""), reason: it.reason ?? "" }); continue; }
      const o = snapBps((u) => provider(it.ticker, u), w, it.pA!, c);
      if (!o.ok || o.S === null) { exclusions.push({ block: w.id, ticker: it.ticker, category: "outcome-unavailable", reason: o.reason ?? "outcome-unavailable" }); continue; }
      const cs = callSide(provider(it.ticker, w.A), fx.sol, w, c);
      const fresh = cs.rowF![4] === 0 && cs.rowA![4] === 0 && o.rowO![4] === 0;
      rows.push({
        block: w.id, i, ticker: it.ticker, season: nyOffsetSec(w.A) === -4 * HOUR ? "EDT" : "EST", holidayMonday: !isSession(ymd(w.A + 2 * HOUR)),
        pF: it.pF!, pA: it.pA!, pO: o.pO!, oUsedUtc: iso(o.oUsed!), substituted: o.substituted, fresh,
        rBps: it.rBps!, rSolBps: it.rSolBps!, beta: it.beta!, sBps: it.sBps!, restBps: it.restBps!, S: o.S,
        model: it.model!, status: it.status, shat: it.shat, deployed: it.shat ?? 0, lo: it.lo, hi: it.hi, floorBps: it.floorBps,
        ahat: wc.ahat!, chat: wc.chat!, b2hat: wc.b2hat!, b1: -it.rBps!, b2: wc.b2hat! * it.rBps!,
      });
    }
  });
  return { series, weekends, calls, rows, exclusions, provider };
}

// ---------------------------------------------------------------- statistics

const byWeekend = <T extends { i: number }>(rows: T[]): T[][] => {
  const m = new Map<number, T[]>();
  for (const r of rows) { const a = m.get(r.i); if (a) a.push(r); else m.set(r.i, [r]); }
  return [...m.keys()].sort((a, b) => a - b).map((k) => m.get(k)!);
};

export interface Interval { value: number; lo: number; hi: number; resamples: number; dropped: number }

function interval<T extends { i: number }>(rows: T[], stat: (rows: T[]) => number, c: RuleConstants): Interval {
  const { reps, dropped } = clusterBootstrap(byWeekend(rows), stat, c.bootstrap.resamples, c.bootstrap.seed);
  const [lo, hi] = percentileCI(reps);
  return { value: stat(rows), lo, hi, resamples: reps.length, dropped };
}

/** The κ fit: WLS through the origin of S on s and r − s, weights 1/σ_k² with σ_k the sample sd of S over the ticker's rows in `rows`. */
export function kappaFit(rows: Pick<EvalRow, "ticker" | "sBps" | "restBps" | "S">[]): { a: number; c: number; sigma: Record<string, number>; weightShare: Record<string, number> } | null {
  const sigma: Record<string, number> = {};
  for (const t of new Set(rows.map((r) => r.ticker))) {
    const v = sd(rows.filter((r) => r.ticker === t).map((r) => r.S));
    if (v > 0) sigma[t] = v;
  }
  const use = rows.filter((r) => sigma[r.ticker]);
  const w = use.map((r) => 1 / sigma[r.ticker] ** 2);
  const f = wlsOrigin2(use.map((r) => r.sBps), use.map((r) => r.restBps), use.map((r) => r.S), w);
  if (!f) return null;
  const tot = w.reduce((s, x) => s + x, 0);
  const weightShare: Record<string, number> = {};
  use.forEach((r, k) => (weightShare[r.ticker] = (weightShare[r.ticker] ?? 0) + w[k] / tot));
  return { ...f, sigma, weightShare };
}

const mae = (xs: number[]) => mean(xs.map(Math.abs));
type Pred = "deployed" | "model" | "b0" | "b1" | "b2";
const pred = (r: EvalRow, p: Pred) => (p === "deployed" ? r.deployed : p === "model" ? r.model : p === "b0" ? 0 : p === "b1" ? r.b1 : r.b2);
const err = (rows: EvalRow[], p: Pred) => mae(rows.map((r) => r.S - pred(r, p)));

function maeTable(rows: EvalRow[], who: Pred, c: RuleConstants) {
  const out: Record<string, unknown> = { n: rows.length, weekends: new Set(rows.map((r) => r.i)).size, mae: { [who]: err(rows, who), b0: err(rows, "b0"), b1: err(rows, "b1"), b2: err(rows, "b2") } };
  const diff: Record<string, Interval & { beats: boolean; loses: boolean }> = {};
  for (const b of ["b0", "b1", "b2"] as const) {
    const iv = interval(rows, (rs) => err(rs, who) - err(rs, b), c);
    diff[b] = { ...iv, beats: iv.hi < 0, loses: iv.lo > 0 };
  }
  out.diffVs = diff; // MAE(who) − MAE(baseline): negative = the rule's error is smaller; beats = the whole 95% interval is below 0
  return out;
}

const sign = (x: number) => (x > 0 ? 1 : x < 0 ? -1 : 0);
const hitRate = (rows: EvalRow[]) => mean(rows.map((r) => (sign(r.S) === sign(r.shat!) ? 1 : 0)));

function kappaBlock(rows: EvalRow[], c: RuleConstants) {
  const f = kappaFit(rows);
  if (!f) return { n: rows.length, singular: true };
  const ka = interval(rows, (rs) => { const g = kappaFit(rs); return g ? -g.a : NaN; }, c);
  const kr = interval(rows, (rs) => { const g = kappaFit(rs); return g ? -g.c : NaN; }, c);
  return { n: rows.length, weekends: new Set(rows.map((r) => r.i)).size, tickers: new Set(rows.map((r) => r.ticker)).size, kappa: ka, kappaRest: kr, ahat: f.a, chat: f.c, sigmaBps: f.sigma, weightShare: f.weightShare };
}

/** Per ticker: one σ, so the weights are constant and the fit is OLS through the origin on the ticker's rows. */
function perTickerKappa(rows: EvalRow[], c: RuleConstants) {
  const out: Record<string, unknown> = {};
  for (const t of c.tickers) {
    const rs = rows.filter((r) => r.ticker === t);
    if (rs.length < 3) { out[t] = { n: rs.length }; continue; }
    out[t] = kappaBlock(rs, c);
  }
  return out;
}

function interceptRefit(rows: EvalRow[], c: RuleConstants) {
  const fit = (rs: EvalRow[]) => {
    const sig: Record<string, number> = {};
    for (const t of new Set(rs.map((r) => r.ticker))) { const v = sd(rs.filter((r) => r.ticker === t).map((r) => r.S)); if (v > 0) sig[t] = v; }
    const u = rs.filter((r) => sig[r.ticker]);
    return wls(u.map((r) => [1, r.sBps, r.restBps]), u.map((r) => r.S), u.map((r) => 1 / sig[r.ticker] ** 2));
  };
  const f = fit(rows);
  if (!f) return { singular: true };
  return {
    n: rows.length, interceptBps: interval(rows, (rs) => fit(rs)?.[0] ?? NaN, c),
    kappa: interval(rows, (rs) => { const g = fit(rs); return g ? -g[1] : NaN; }, c),
    kappaRest: interval(rows, (rs) => { const g = fit(rs); return g ? -g[2] : NaN; }, c),
  };
}

// β_dark vs β_open: the control. Whole-sample slopes with week-clustered intervals, plus the trailing values at the last anchor.
interface Win { i: number; rT: number; rS: number }

function darkWins(s: Stitched, sol: SolPts, weekends: Weekend[], c: RuleConstants): Win[] {
  const out: Win[] = [];
  weekends.forEach((w, i) => {
    for (const [a, b] of w.windows) {
      const pa = rowAt(s, a, c.staleMaxMin), pb = rowAt(s, b, c.staleMaxMin), sa = solAt(sol, a, c.staleMaxMin), sb = solAt(sol, b, c.staleMaxMin);
      if (pa && pb && sa !== null && sb !== null && !straddles(s, a, b)) out.push({ i, rT: Math.log(pb[1] / pa[1]), rS: Math.log(sb / sa) });
    }
  });
  return out;
}

/** One window per NYSE session: from the first whole hour at or after the 09:30 ET open (the row grid is hourly), 6 hours long. Clustered by the week's weekend index. */
function openWins(s: Stitched, sol: SolPts, weekends: Weekend[], c: RuleConstants): Win[] {
  const out: Win[] = [];
  const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 1000;
  weekends.forEach((w, i) => {
    // the sessions that follow weekend i: its next session up to (not including) weekend i + 1's anchor
    const end = weekends[i + 1]?.A ?? w.A + 7 * 86400;
    for (let d = w.nextSession; day(d) < end; d = ymd(day(d) + 86400)) {
      if (!isSession(d)) continue;
      const t0 = Math.ceil(sessionOpen(d) / HOUR) * HOUR, t1 = t0 + c.betaOpen.windowHours * HOUR;
      if (t1 > end) break;
      const pa = rowAt(s, t0, c.staleMaxMin), pb = rowAt(s, t1, c.staleMaxMin), sa = solAt(sol, t0, c.staleMaxMin), sb = solAt(sol, t1, c.staleMaxMin);
      if (pa && pb && sa !== null && sb !== null && !straddles(s, t0, t1)) out.push({ i, rT: Math.log(pb[1] / pa[1]), rS: Math.log(sb / sa) });
    }
  });
  return out;
}

const slope = (ws: Win[]) => olsOrigin(ws.map((x) => x.rS), ws.map((x) => x.rT));

function betaControl(run: SeriesRun, fx: BacktestFixture, c: RuleConstants) {
  const out: Record<string, unknown> = {};
  const last = run.weekends.length - 1;
  for (const t of c.tickers) {
    const s = run.provider(t as Ticker, fx.cutoff);
    const dark = darkWins(s, fx.sol, run.weekends, c), open = openWins(s, fx.sol, run.weekends, c);
    // trailing values as of the last anchor: β_dark from the call (13 weekends strictly before), β_open over the trailing 13 weeks of sessions before A
    const trail = open.filter((x) => x.i >= last - c.betaOpen.lookbackWeeks && x.i < last);
    out[t] = {
      dark: { windows: dark.length, ...interval(dark, slope, c) },
      open: { windows: open.length, ...interval(open, slope, c) },
      darkMinusOpen: (() => {
        const rows = [...dark.map((x) => ({ ...x, k: 0 })), ...open.map((x) => ({ ...x, k: 1 }))];
        return interval(rows, (rs) => slope(rs.filter((x) => x.k === 0)) - slope(rs.filter((x) => x.k === 1)), c);
      })(),
      trailingAtLastAnchor: {
        betaDark: run.calls[last].items.find((x) => x.ticker === t)?.beta ?? null,
        betaDarkWindows: run.calls[last].items.find((x) => x.ticker === t)?.betaWindows ?? 0,
        betaOpen: trail.length >= c.betaOpen.minWindows ? slope(trail) : null,
        betaOpenWindows: trail.length,
      },
    };
  }
  return out;
}

/**
 * Timing curve (descriptive): for each evaluated row on a regular Monday (no holiday), the share of the snap already realised at each hour
 * between A and O, ln(P(t)/P(A)) / ln(P(O)/P(A)), indexed by hours before O (the bell is always 30 minutes before O). Only rows whose
 * |S| ≥ floor_k enter (a share of a near-zero snap is noise). Median and quartiles per hour, plus the pooled slope Σx·S / ΣS² (robust to small S).
 */
function timingCurve(run: SeriesRun) {
  const pts = new Map<number, { share: number[]; x: number[]; S: number[] }>();
  let used = 0;
  for (const r of run.rows) {
    if (r.holidayMonday || Math.abs(r.S) < r.floorBps) continue;
    const w = run.weekends[r.i];
    const O = Date.parse(r.oUsedUtc) / 1000;
    const s = run.provider(r.ticker, O);
    used++;
    for (let t = w.A + HOUR; t <= O; t += HOUR) {
      const row = rowAt(s, t, 180);
      if (!row) continue;
      const x = 1e4 * Math.log(row[1] / r.pA);
      const k = (O - t) / HOUR;
      const e = pts.get(k) ?? { share: [], x: [], S: [] };
      e.share.push(x / r.S); e.x.push(x); e.S.push(r.S);
      pts.set(k, e);
    }
  }
  const curve = [...pts.entries()].sort((a, b) => b[0] - a[0]).map(([k, e]) => ({
    hoursBeforeO: k, n: e.share.length, medianShare: median(e.share), q25: quantile(e.share, 0.25), q75: quantile(e.share, 0.75),
    pooledShare: e.x.reduce((s, x, j) => s + x * e.S[j], 0) / e.S.reduce((s, y) => s + y * y, 0),
  }));
  return { rowsUsed: used, note: "rows with |S| >= floor_k on regular Mondays; hoursBeforeO = 0 is the outcome hour O (share 1 by definition); the bell is at O - 0.5 h", curve };
}

/** |ln(stitched P(O) / the xStock coin's own CoinGecko price)| in bps, coin point at or before O within 2 h: the outcome's own measurement noise. */
function coinGap(run: SeriesRun, fx: BacktestFixture) {
  const out: Record<string, { n: number; medianBps: number; p90Bps: number }> = {};
  const all: number[] = [];
  for (const t of Object.keys(fx.coin)) {
    const pts = fx.coin[t];
    const g: number[] = [];
    for (const r of run.rows.filter((x) => x.ticker === t)) {
      const O = Date.parse(r.oUsedUtc) / 1000;
      let lo = 0, hi = pts.length - 1, ans = -1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m][0] <= O) { ans = m; lo = m + 1; } else hi = m - 1; }
      if (ans < 0 || O - pts[ans][0] > 2 * HOUR) continue;
      g.push(Math.abs(Math.log(r.pO / pts[ans][1])) * 1e4);
    }
    all.push(...g);
    out[t] = { n: g.length, medianBps: median(g), p90Bps: quantile(g, 0.9) };
  }
  return { pooled: { n: all.length, medianBps: median(all), p90Bps: quantile(all, 0.9) }, perTicker: out };
}

/** Weekend volume (candles inside (F, A]) by quote asset, over the fixture's pools (reserve ≥ the gate), for the evaluated weekend range. */
function volumeShare(run: SeriesRun, fx: BacktestFixture) {
  const first = Math.min(...run.rows.map((r) => r.i)), last = run.weekends.length - 1;
  const out: Record<string, Record<string, number>> = {};
  for (const t of Object.keys(fx.pools)) {
    const vol: Record<string, number> = {};
    for (const p of fx.pools[t]) {
      let v = 0;
      for (const k of p.ohlcv) {
        const end = k[0] + HOUR;
        for (let i = first; i <= last; i++) { const w = run.weekends[i]; if (end > w.F && end <= w.A) { v += k[5]; break; } }
      }
      vol[p.quote] = (vol[p.quote] ?? 0) + v;
    }
    const tot = Object.values(vol).reduce((s, x) => s + x, 0);
    out[t] = Object.fromEntries(Object.entries(vol).map(([q, v]) => [q, tot ? v / tot : 0]));
    out[t].totalUsd = tot;
  }
  return { range: [run.weekends[first].id, run.weekends[last].id], note: "share of USD volume in candles ending inside (F, A], pools with reserve >= the gate", perTicker: out };
}

function exclusionSummary(run: SeriesRun, c: RuleConstants) {
  const per: Record<string, Record<string, number>> = {};
  const reasons: Record<string, number> = {};
  for (const t of c.tickers) per[t] = { tickerWeekends: run.weekends.length, evaluated: 0, "pre-data": 0, "warm-up": 0, "data-quality": 0, "outcome-unavailable": 0 };
  for (const r of run.rows) per[r.ticker].evaluated++;
  for (const e of run.exclusions) {
    per[e.ticker][e.category]++;
    if (e.category === "outcome-unavailable") reasons["outcome-unavailable"] = (reasons["outcome-unavailable"] ?? 0) + 1;
    if (e.category === "data-quality") for (const p of e.reason.split("+")) if (DATA_QUALITY.includes(p)) reasons[p] = (reasons[p] ?? 0) + 1;
  }
  for (const t of c.tickers) {
    const x = per[t];
    const inRange = x.tickerWeekends - x["pre-data"];
    x.gatedRate = inRange ? (x["data-quality"] + x["outcome-unavailable"]) / inRange : 0;
  }
  return {
    perTicker: per, gatedReasons: reasons,
    list: run.exclusions.filter((e) => e.category === "data-quality" || e.category === "outcome-unavailable"),
    note: "gatedRate = (data-quality + outcome-unavailable) / ticker-weekends with data; warm-up rows (beta windows, sigma, fit) are not exclusions of quality",
  };
}

/**
 * The pre-stated headline switch (complexity.md L4, frozen with RULE.md): lead with the decomposition and the sealed record when the
 * deployed-policy MAE beats none of B0/B2 with a paired interval excluding 0, OR the evaluated abstain rate exceeds 70%, OR the live call
 * abstains on a majority of tickers (null = not known yet). Presentation only: no constant changes.
 */
export function headlineSwitch(x: { beatsB0: boolean; beatsB2: boolean; abstainRate: number | null; liveMajorityAbstain: boolean | null }) {
  const beatsNone = !x.beatsB0 && !x.beatsB2;
  const abstainOver70 = x.abstainRate === null || x.abstainRate > 0.7;
  const switchApplied = beatsNone || abstainOver70 || x.liveMajorityAbstain === true;
  return {
    rule: "complexity.md L4 (frozen with RULE.md): switch when the deployed-policy MAE beats none of B0/B2 with a paired interval excluding 0, OR the abstain rate on the evaluated set exceeds 70%, OR the live call abstains on a majority of tickers",
    deployedBeatsB0: x.beatsB0, deployedBeatsB2: x.beatsB2, beatsNone, abstainRate: x.abstainRate, abstainOver70,
    liveCallMajorityAbstain: x.liveMajorityAbstain, liveCallNote: "decided by the 2026-W50 live call (computed at the Sun 13 Dec 22:00 UTC anchor), not by the backtest",
    switchApplied,
    lead: switchApplied ? "decomposition + sealed record (forecast is a secondary line)" : x.liveMajorityAbstain === null ? "forecast (pending the live-call condition)" : "forecast",
  };
}

// ---------------------------------------------------------------- the whole result

export function backtest(rule: LoadedRule, fx: BacktestFixture, fixtureSha256: string) {
  if (fx.ruleHash !== rule.sha256) throw new Error(`fixture cut under rule ${fx.ruleHash.slice(0, 8)}, not ${rule.hash8}`);
  const c = rule.constants;
  const P = runSeries(rule, fx, "primary");
  const rows = P.rows;
  const called = rows.filter((r) => r.status === "call");
  const banded = rows.filter((r) => r.lo !== null);

  const deployed = maeTable(rows, "deployed", c);
  const conditional = called.length ? maeTable(called, "model", c) : { n: 0 };
  const modelAll = maeTable(rows, "model", c);
  const k6 = { evaluatedRows: rows.length, nonAbstained: called.length, abstained: rows.length - called.length, abstainRate: rows.length ? (rows.length - called.length) / rows.length : null };
  const hit = called.length ? interval(called, hitRate, c) : null;
  const inBand = { n: banded.length, coverage: banded.length ? mean(banded.map((r) => (r.S >= r.lo! && r.S <= r.hi! ? 1 : 0))) : null, nominal: c.band.hi - c.band.lo };

  const kappa = kappaBlock(rows, c);
  const A = run2(rule, fx);

  const dDiff = deployed.diffVs as Record<string, { beats: boolean }>;
  const headline = headlineSwitch({ beatsB0: dDiff.b0.beats, beatsB2: dDiff.b2.beats, abstainRate: k6.abstainRate, liveMajorityAbstain: null });

  const kp = kappa as { kappa?: Interval; n: number; weekends?: number; tickers?: number };
  const r1 = (x: number) => x.toFixed(2);
  const claim = kp.kappa
    ? kp.kappa.lo <= 0 && kp.kappa.hi >= 0
      ? `With ${kp.weekends} weekends we cannot distinguish κ from 0 (interval ${r1(kp.kappa.lo)}, ${r1(kp.kappa.hi)}).`
      : `Across ${kp.weekends} evaluated weekends and ${kp.tickers} tickers, the xStock pool price 30 minutes after the NYSE open had returned κ = ${r1(kp.kappa.value)} of the SOL-explained weekend move (95% CI ${r1(kp.kappa.lo)}, ${r1(kp.kappa.hi)}).`
    : "κ fit singular";

  return {
    v: 1, generatedBy: "scripts/backtest.ts (lib/backtest.ts)", ruleHash: rule.sha256, ruleVersion: c.version,
    fixture: { path: "data/fixtures/backtest/inputs.json.gz", sha256: fixtureSha256, lastBlock: fx.lastBlock, cutoffUtc: iso(fx.cutoff), cutAtUtc: fx.cutAtUtc },
    bootstrap: { seed: c.bootstrap.seed, resamples: c.bootstrap.resamples, cluster: "weekend", interval: "95% percentile (type 7)" },
    weekends: { first: P.weekends[0].id, last: P.weekends.at(-1)!.id, count: P.weekends.length, firstEvaluated: rows.length ? P.weekends[Math.min(...rows.map((r) => r.i))].id : null, evaluated: new Set(rows.map((r) => r.i)).size },
    claim,
    headline,
    k6,
    deployedPolicy: deployed,
    modelBeforeAbstainGate: modelAll,
    conditionalNonAbstained: conditional,
    hitRateNonAbstained: hit,
    inBand,
    kappa,
    perTickerKappa: perTickerKappa(rows, c),
    robustness: {
      intercept: interceptRefit(rows, c),
      season: { EST: kappaBlock(rows.filter((r) => r.season === "EST"), c), EDT: kappaBlock(rows.filter((r) => r.season === "EDT"), c) },
      freshOnly: kappaBlock(rows.filter((r) => r.fresh), c),
      outcomeNotSubstituted: kappaBlock(rows.filter((r) => !r.substituted), c),
      solQuotedSeries: A,
      allSixTickers: { included: c.tickers, note: "every ticker's gated rate is under the 15% reporting threshold (exclusions.perTicker), so the headline κ already uses all six; gated rows have no price and cannot enter any fit" },
    },
    betaDarkVsOpen: betaControl(P, fx, c),
    timing: timingCurve(P),
    outcomeMeasurementNoise: coinGap(P, fx),
    volumeShareByQuote: volumeShare(P, fx),
    exclusions: exclusionSummary(P, c),
    calls: P.calls.map((wc) => ({
      block: wc.weekend.id, ahat: wc.ahat, chat: wc.chat, b2hat: wc.b2hat, fitRows: wc.fitRows, fitWeekends: wc.fitWeekends, q: wc.q,
      items: wc.items.map((it) => ({ t: it.ticker, st: it.status, why: it.reason, model: it.model, shat: it.shat, lo: it.lo, hi: it.hi })),
    })),
    rows,
  };
}

/** The labelled robustness series: the same rule on the stitch that also admits SOL-quoted pools (never the call, seal or card). */
function run2(rule: LoadedRule, fx: BacktestFixture) {
  const c = rule.constants;
  const R = runSeries(rule, fx, "all");
  const called = R.rows.filter((r) => r.status === "call");
  return {
    label: "series 'all' = USDC/USDT + SOL-quoted pools; robustness only",
    kappa: kappaBlock(R.rows, c),
    deployedPolicy: maeTable(R.rows, "deployed", c),
    k6: { evaluatedRows: R.rows.length, nonAbstained: called.length, abstainRate: R.rows.length ? (R.rows.length - called.length) / R.rows.length : null },
  };
}

export type BacktestResult = ReturnType<typeof backtest>;

// ---------------------------------------------------------------- outputs

/** Round every float to 10 significant digits so the committed JSON is stable text (verify_offline compares at this precision). */
export function stableJson(x: unknown): string {
  return JSON.stringify(x, (_k, v) => (typeof v === "number" && Number.isFinite(v) && !Number.isInteger(v) ? Number(v.toPrecision(10)) : v), 1) + "\n";
}

export const CSV_COLUMNS = ["block", "ticker", "season", "pF", "pA", "pO", "oUsedUtc", "substituted", "rBps", "rSolBps", "beta", "sBps", "restBps", "S", "model", "status", "shat", "deployed", "lo", "hi", "floorBps", "b1", "b2"] as const;

/** data/kappa-inputs.csv: every evaluated row, enough to recompute κ (S on s and r − s, weights 1/σ_k²) and every MAE in a spreadsheet. */
export function kappaCsv(rows: EvalRow[]): string {
  const f = (v: unknown) => (v === null ? "" : typeof v === "number" ? String(Number.isInteger(v) ? v : Number(v.toPrecision(10))) : String(v));
  return [CSV_COLUMNS.join(","), ...rows.map((r) => CSV_COLUMNS.map((k) => f(r[k])).join(","))].join("\n") + "\n";
}
