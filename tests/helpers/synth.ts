// SYNTHETIC, TEST-ONLY world (never shown as data): hourly pool candles for two tickers and SOL/USD, built so that every quantity of the rule
// has a known answer. Dark-window returns are exactly β × SOL's, and the A→O snap is exactly a·s + c·(r − s) in log terms, so the engine must
// recover β, â, ĉ and the call to floating-point precision.
import { weekendsBetween, type Weekend } from "../../lib/calendar.ts";
import { HOUR, type RawPool } from "../../lib/stitch.ts";
import { parseRule, type LoadedRule } from "../../lib/ruleConstants.ts";
import { mulberry32 } from "../../lib/stats.ts";
import type { SolPts } from "../../lib/quality.ts";
import type { Ticker } from "../../lib/tickers.ts";
import { readFileSync } from "node:fs";

export const TRUE = { a: -0.4, c: -0.1, beta: { SPYx: 0.5, NVDAx: 1.2 } as Record<string, number> };
export const SYN_TICKERS: Ticker[] = ["SPYx", "NVDAx"];

/** The frozen RULE.md with the ticker set narrowed to the synthetic pair and a uniform 20-bps floor (test-only override). */
export function synthRule(): LoadedRule {
  const r = parseRule(readFileSync("RULE.md", "utf8"));
  const c = structuredClone(r.constants);
  c.tickers = SYN_TICKERS;
  c.floor.floorBps = { SPYx: 20, NVDAx: 20 };
  return { ...r, constants: c };
}

export interface World { weekends: Weekend[]; sol: SolPts; pools: Map<Ticker, RawPool[]>; logP: Map<Ticker, Map<number, number>>; logSol: Map<number, number> }

export function buildWorld(fromSunday = "2025-06-29", toSunday = "2026-03-29", seed = 7): World {
  const rnd = mulberry32(seed);
  const gauss = () => { const u = rnd() || 1e-12, v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const weekends = weekendsBetween(fromSunday, toSunday);
  const start = weekends[0].F - 20 * 24 * HOUR; // ≥ 14 days of history before the first weekend (pool minimum history)
  const end = weekends.at(-1)!.O + 5 * 24 * HOUR;
  // SOL: hourly log random walk, 1% per hour.
  const logSol = new Map<number, number>();
  let ls = Math.log(150);
  for (let t = start; t <= end; t += HOUR) { logSol.set(t, ls); ls += 0.01 * gauss(); }
  const sol: SolPts = [...logSol.entries()].map(([t, l]) => [t, Math.exp(l)]);
  const pools = new Map<Ticker, RawPool[]>();
  const logP = new Map<Ticker, Map<number, number>>();
  for (const tk of SYN_TICKERS) {
    const beta = TRUE.beta[tk];
    const lp = new Map<number, number>();
    let x = Math.log(tk === "SPYx" ? 600 : 180);
    // Mark weekend segments: [F, darkStart] free move, [darkStart, A] exact β × SOL, (A, O] forced to hit the snap at O.
    const seg = (t: number) => weekends.find((w) => t > w.F - HOUR && t <= w.O);
    for (let t = start; t <= end; t += HOUR) {
      if (t === start) { lp.set(t, x); continue; }
      const w = seg(t);
      const dSol = logSol.get(t)! - logSol.get(t - HOUR)!;
      if (w && t > w.darkStart && t <= w.A) x += beta * dSol;
      else if (w && t > w.A && t <= w.O) {
        const r = lp.get(w.A)! - lp.get(w.F)!;
        const s = beta * (logSol.get(w.A)! - logSol.get(w.F)!);
        const target = lp.get(w.A)! + TRUE.a * s + TRUE.c * (r - s);
        const left = (w.O - t) / HOUR; // hours remaining after this one
        x = left === 0 ? target : x + (target - x) / (left + 1);
      } else x += 0.004 * gauss();
      lp.set(t, x);
    }
    logP.set(tk, lp);
    // One USDC pool; the candle labelled L (start) closes at the price of hour L + 1 h (its end).
    const ohlcv = [...lp.entries()].filter(([t]) => t > start).map(([t, l]) => { const c = Math.exp(l); return [t - HOUR, c, c, c, c, 1000]; });
    pools.set(tk, [{ addr: `${tk}-pool`, quote: "USDC", side: "base", reserveUsd: 1e6, dex: "synthetic", createdAt: "", ohlcv }]);
  }
  return { weekends, sol, pools, logP, logSol };
}

/** Independent hand computation of the call for weekend w from the generator's own numbers (no engine code). */
export function handModel(world: World, tk: Ticker, w: Weekend) {
  const lp = world.logP.get(tk)!;
  const r = lp.get(w.A)! - lp.get(w.F)!;
  const rSol = world.logSol.get(w.A)! - world.logSol.get(w.F)!;
  const s = TRUE.beta[tk] * rSol;
  return { r: 1e4 * r, s: 1e4 * s, rest: 1e4 * (r - s), model: 1e4 * (TRUE.a * s + TRUE.c * (r - s)) };
}
