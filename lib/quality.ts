// Quality gates of the rule: which prices exist at F, A, O and at the 6-hour window ends, under the frozen gates.
// Pure functions of a stitched series (already truncated at the information cutoff) and the SOL/USD points.
import { HOUR, type Row, type Stitched } from "./stitch.ts";
import type { Weekend } from "./calendar.ts";
import type { RuleConstants } from "./ruleConstants.ts";

export type SolPts = [number, number][]; // [tsSec, usd], ascending

/** SOL(t) = the last market_chart/range point at or before t, if it is at most `staleMaxMin` old. */
export function solAt(pts: SolPts, t: number, staleMaxMin: number): number | null {
  let lo = 0, hi = pts.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (pts[m][0] <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  if (ans < 0 || t - pts[ans][0] > staleMaxMin * 60) return null;
  return pts[ans][1];
}

/** The stitched row ending at t if its stale lag is within the gate. */
export function rowAt(s: Stitched, t: number, staleMaxMin: number): Row | null {
  const r = s.byTs.get(t);
  return r && r[4] <= staleMaxMin ? r : null;
}

/** A level shift (split, rebase) at hour t with a < t ≤ b breaks every quantity spanning (a, b]. */
export const straddles = (s: Stitched, a: number, b: number) => s.levelShifts.some((t) => t > a && t <= b);

export interface WindowReturn { a: number; b: number; rT: number; rS: number }

/** Valid non-overlapping 6-hour dark windows of a weekend: both ends priced (ticker + SOL), no level shift inside. Log returns. */
export function darkWindows(s: Stitched, sol: SolPts, w: Weekend, c: RuleConstants): WindowReturn[] {
  const out: WindowReturn[] = [];
  for (const [a, b] of w.windows) {
    const pa = rowAt(s, a, c.staleMaxMin), pb = rowAt(s, b, c.staleMaxMin);
    const sa = solAt(sol, a, c.staleMaxMin), sb = solAt(sol, b, c.staleMaxMin);
    if (!pa || !pb || sa === null || sb === null || straddles(s, a, b)) continue;
    out.push({ a, b, rT: Math.log(pb[1] / pa[1]), rS: Math.log(sb / sa) });
  }
  return out;
}

export interface CallSide { ok: boolean; reasons: string[]; pF: number | null; pA: number | null; solF: number | null; solA: number | null; rowF: Row | null; rowA: Row | null }

/** What a Sunday caller has at A: P(F), P(A) (stale ≤ gate), SOL(F), SOL(A), and no level shift in (F, A]. */
export function callSide(s: Stitched, sol: SolPts, w: Weekend, c: RuleConstants): CallSide {
  const reasons: string[] = [];
  const rowF = rowAt(s, w.F, c.staleMaxMin), rowA = rowAt(s, w.A, c.staleMaxMin);
  const solF = solAt(sol, w.F, c.staleMaxMin), solA = solAt(sol, w.A, c.staleMaxMin);
  if (!s.rows.length || w.F < s.rows[0][0]) reasons.push("pre-data");
  else {
    if (!rowF) reasons.push("stale-F");
    if (!rowA) reasons.push("stale-A");
    if (solF === null || solA === null) reasons.push("sol-missing");
    if (straddles(s, w.F, w.A)) reasons.push("level-shift");
  }
  return { ok: reasons.length === 0, reasons, pF: rowF?.[1] ?? null, pA: rowA?.[1] ?? null, solF, solA, rowF, rowA };
}

export interface OutcomeSide { ok: boolean; reason: string | null; oUsed: number | null; substituted: boolean; pO: number | null; rowO: Row | null; tried: { ts: number; why: string }[] }

/**
 * P(O) with the pre-registered ladder. Step k (0 … ladderSteps) tries the row ending at O + k h. It counts only if
 * Scoring passes a per-step series (step k = the stitch truncated at O + (k + 1) h, i.e. what exists when that hour can be scored).
 * (1) its stale lag ≤ staleMaxMin, (2) the O gate (HUMAN-TODO 20, frozen in RULE.md as proposed; the human did not edit it before the freeze): staleLagMin ≤ minutes from the open to that hour,
 * i.e. the series' last printed candle ends after the bell, and (3) no level shift in (A, that hour]. Nothing → outcome unavailable.
 */
export function outcomeSide(series: Stitched | ((step: number) => Stitched), w: Weekend, c: RuleConstants): OutcomeSide {
  const tried: { ts: number; why: string }[] = [];
  for (let k = 0; k <= c.outcome.ladderSteps; k++) {
    const t = w.O + k * HOUR;
    const s = typeof series === "function" ? series(k) : series;
    const r = s.byTs.get(t);
    let why = "ok";
    if (!r) why = "no-row";
    else if (r[4] > c.staleMaxMin) why = "stale";
    else if (r[4] > (t - w.open) / 60) why = "pre-open-print";
    else if (straddles(s, w.A, t)) why = "level-shift";
    tried.push({ ts: t, why });
    if (why === "ok") return { ok: true, reason: null, oUsed: t, substituted: k > 0, pO: r![1], rowO: r!, tried };
  }
  return { ok: false, reason: "outcome-unavailable:" + tried.map((x) => x.why).join(","), oUsed: null, substituted: false, pO: null, rowO: null, tried };
}
