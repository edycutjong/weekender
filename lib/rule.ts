// The rule (RULE.md v1). ONE implementation: the backtest, the live call and the offline verifier all call runRule().
// Walk-forward by construction: the call for weekend i is computed ONLY from series(ticker, A_i), a stitch truncated at the anchor,
// so no candle ending after A_i exists for it (protocol invariant 3). Earlier calls are memoised from their own anchors (recursive residuals).
import type { Weekend } from "./calendar.ts";
import type { Stitched } from "./stitch.ts";
import type { Ticker } from "./tickers.ts";
import type { LoadedRule, RuleConstants } from "./ruleConstants.ts";
import { callSide, darkWindows, outcomeSide, type SolPts, type WindowReturn } from "./quality.ts";
import { olsOrigin, quantile, sd, wlsOrigin1, wlsOrigin2 } from "./stats.ts";

export type SeriesProvider = (ticker: Ticker, untilTs: number) => Stitched;

export interface RuleInput {
  rule: LoadedRule;
  weekends: Weekend[]; // ascending; every weekend from the first Sunday after the xStocks launch through the target weekend
  sol: SolPts;
  series: SeriesProvider;
  tickers?: Ticker[]; // default: rule.constants.tickers
}

export interface BetaDark { beta: number | null; windows: number; weekends: number }

export interface CallItem {
  ticker: Ticker;
  status: "call" | "abstain" | "no-call";
  reason: string | null; // why no-call (data) or "inside-floor" (abstain)
  pF: number | null; pA: number | null;
  rBps: number | null; rSolBps: number | null;
  beta: number | null; betaWindows: number; betaWeekends: number;
  sBps: number | null; restBps: number | null;
  sigma: number | null;
  model: number | null; // â·s + ĉ·(r − s) in bps, before the abstain gate (used for recursive residuals)
  shat: number | null; // the call (null on abstain / no-call)
  lo: number | null; hi: number | null; // 10th–90th percentile band around the model value
  floorBps: number;
}

export interface WeekendCall {
  weekend: Weekend;
  asOf: number; // = A
  ahat: number | null; chat: number | null; b2hat: number | null;
  fitRows: number; fitWeekends: number; fitReason: string | null;
  residuals: number; q: [number, number] | null;
  items: CallItem[];
}

/** One evaluable row (as seen at some cutoff): the inputs and outcome of a past ticker-weekend. */
export interface FitRow { i: number; ticker: Ticker; s: number; rest: number; r: number; S: number }

const L = (x: number) => 1e4 * x;

/** β_dark of weekend index i: OLS through the origin of ticker on SOL 6-hour log returns, windows from ≥ 13 weekends strictly before i, extended one at a time to ≤ 20 until ≥ 80 windows. */
export function betaDark(windowsByWeekend: WindowReturn[][], i: number, c: RuleConstants): BetaDark {
  const { lookbackWeekends, maxLookbackWeekends, minWindows } = c.betaDark;
  const pool: WindowReturn[] = [];
  let weekends = 0;
  for (let k = 1; k <= maxLookbackWeekends && i - k >= 0; k++) {
    pool.push(...windowsByWeekend[i - k]);
    weekends = k;
    if (k >= lookbackWeekends && pool.length >= minWindows) break;
  }
  if (pool.length < minWindows) return { beta: null, windows: pool.length, weekends };
  return { beta: olsOrigin(pool.map((x) => x.rS), pool.map((x) => x.rT)), windows: pool.length, weekends };
}

interface TickerView {
  windows: WindowReturn[][]; // per weekend index ≤ i
  call: ReturnType<typeof callSide>[];
  beta: BetaDark[];
  outcome: (ReturnType<typeof outcomeSide> | null)[]; // null for weekends whose ladder end is after the cutoff
}

function viewAt(s: Stitched, input: RuleInput, i: number, cutoff: number): TickerView {
  const c = input.rule.constants;
  const ws = input.weekends.slice(0, i + 1);
  const windows = ws.map((w) => darkWindows(s, input.sol, w, c));
  const call = ws.map((w) => callSide(s, input.sol, w, c));
  const beta = ws.map((_, j) => betaDark(windows, j, c));
  const ladderEnd = (w: Weekend) => w.O + c.outcome.ladderSteps * 3600;
  const outcome = ws.map((w) => (ladderEnd(w) <= cutoff ? outcomeSide(s, w, c) : null));
  return { windows, call, beta, outcome };
}

/** Rows known at the cutoff of weekend i: every ticker-weekend j < i with call-side OK, β present and an outcome. */
export function fitRowsAt(views: Map<Ticker, TickerView>, i: number): FitRow[] {
  const rows: FitRow[] = [];
  for (const [ticker, v] of views) {
    for (let j = 0; j < i; j++) {
      const cs = v.call[j], b = v.beta[j], o = v.outcome[j];
      if (!cs.ok || b.beta === null || !o?.ok) continue;
      const r = Math.log(cs.pA! / cs.pF!), rSol = Math.log(cs.solA! / cs.solF!);
      const s = b.beta * rSol;
      rows.push({ i: j, ticker, s: L(s), rest: L(r - s), r: L(r), S: L(Math.log(o.pO! / cs.pA!)) });
    }
  }
  return rows;
}

/**
 * Walk forward over every weekend (or up to `uptoIndex`) and return each weekend's call, computed only from data ≤ its anchor.
 */
export function runRule(input: RuleInput, uptoIndex = input.weekends.length - 1): WeekendCall[] {
  const c = input.rule.constants;
  const tickers = input.tickers ?? c.tickers;
  const calls: WeekendCall[] = [];
  for (let i = 0; i <= uptoIndex; i++) {
    const w = input.weekends[i];
    const views = new Map<Ticker, TickerView>();
    for (const t of tickers) views.set(t, viewAt(input.series(t, w.A), input, i, w.A));
    calls.push(callFor(input, views, i, calls));
  }
  return calls;
}

function callFor(input: RuleInput, views: Map<Ticker, TickerView>, i: number, earlier: WeekendCall[]): WeekendCall {
  const c = input.rule.constants;
  const w = input.weekends[i];
  const rows = fitRowsAt(views, i);

  // σ_k over the ticker's own earlier rows; rows of tickers without a usable σ cannot be weighted and stay out of the fit.
  const sigma = new Map<Ticker, number>();
  for (const t of views.keys()) {
    const own = rows.filter((r) => r.ticker === t).map((r) => r.S);
    const v = own.length >= c.fit.minOwnRows ? sd(own) : NaN;
    if (v > 0) sigma.set(t, v);
  }
  const fit = rows.filter((r) => sigma.has(r.ticker));
  const fitWeekends = new Set(fit.map((r) => r.i)).size;
  let ahat: number | null = null, chat: number | null = null, b2hat: number | null = null, fitReason: string | null = null;
  if (fitWeekends < c.fit.minEarlierWeekends) fitReason = `fit-warmup:${fitWeekends}<${c.fit.minEarlierWeekends}`;
  else {
    const wts = fit.map((r) => 1 / sigma.get(r.ticker)! ** 2);
    const ac = wlsOrigin2(fit.map((r) => r.s), fit.map((r) => r.rest), fit.map((r) => r.S), wts);
    if (!ac) fitReason = "fit-singular";
    else { ahat = ac.a; chat = ac.c; }
    const b2 = wlsOrigin1(fit.map((r) => r.r), fit.map((r) => r.S), wts);
    b2hat = Number.isFinite(b2) ? b2 : null;
  }

  // Recursive standardised residuals: (S(j) − model(j)) / σ(j) for every earlier call j whose outcome is known at this cutoff.
  const resid: number[] = [];
  for (const row of rows) {
    const it = earlier[row.i]?.items.find((x) => x.ticker === row.ticker);
    if (it?.model != null && it.sigma) resid.push((row.S - it.model) / it.sigma);
  }
  const q: [number, number] | null = resid.length >= c.band.minResiduals ? [quantile(resid, c.band.lo), quantile(resid, c.band.hi)] : null;

  const items: CallItem[] = [];
  for (const [ticker, v] of views) {
    const cs = v.call[i], b = v.beta[i];
    const floorBps = c.floor.floorBps[ticker];
    if (floorBps == null) throw new Error(`RULE.md has no floorBps for ${ticker}`);
    const base: CallItem = {
      ticker, status: "no-call", reason: null, pF: cs.pF, pA: cs.pA, rBps: null, rSolBps: null, beta: b.beta, betaWindows: b.windows, betaWeekends: b.weekends,
      sBps: null, restBps: null, sigma: sigma.get(ticker) ?? null, model: null, shat: null, lo: null, hi: null, floorBps,
    };
    const why: string[] = [];
    if (!cs.ok) why.push(...cs.reasons);
    if (b.beta === null) why.push(`beta-windows:${b.windows}<${c.betaDark.minWindows}`);
    if (!sigma.has(ticker)) why.push("sigma-warmup");
    if (fitReason) why.push(fitReason);
    if (cs.ok) {
      const r = Math.log(cs.pA! / cs.pF!), rSol = Math.log(cs.solA! / cs.solF!);
      base.rBps = L(r); base.rSolBps = L(rSol);
      if (b.beta !== null) { base.sBps = L(b.beta * rSol); base.restBps = L(r - b.beta * rSol); }
    }
    if (why.length) { items.push({ ...base, reason: why.join("+") }); continue; }
    const model = ahat! * base.sBps! + chat! * base.restBps!;
    const sg = sigma.get(ticker)!;
    const band = q ? { lo: model + sg * q[0], hi: model + sg * q[1] } : { lo: null, hi: null };
    const abstain = Math.abs(model) < floorBps;
    items.push({ ...base, model, ...band, status: abstain ? "abstain" : "call", reason: abstain ? "inside-floor" : null, shat: abstain ? null : model });
  }
  return { weekend: w, asOf: w.A, ahat, chat, b2hat, fitRows: fit.length, fitWeekends, fitReason, residuals: resid.length, q, items };
}

/** The outcome of one ticker-weekend: S in bps with the ladder, never re-deriving the call. Step k reads seriesAt(O + (k + 1) h). */
export function snapBps(seriesAt: (untilTs: number) => Stitched, w: Weekend, pA: number, c: RuleConstants) {
  const o = outcomeSide((k: number) => seriesAt(w.O + (k + 1) * 3600), w, c);
  return { ...o, S: o.ok ? L(Math.log(o.pO! / pA)) : null };
}
