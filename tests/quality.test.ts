// Quality gates on hand-built (test-only) stitched rows: stale gate, level-shift straddle, the outcome ladder and the O gate (HUMAN-TODO 20).
import { describe, expect, it } from "vitest";
import { callSide, outcomeSide, solAt } from "../lib/quality.ts";
import { weekendFor } from "../lib/calendar.ts";
import { loadRule } from "../lib/ruleConstants.ts";
import type { Row, Stitched } from "../lib/stitch.ts";

const c = loadRule().constants;
const w = weekendFor("2026-12-13"); // F Fri 11 Dec 21:00 UTC, A Sun 13 Dec 22:00, open Mon 14:30, O 15:00
const H = 3600;
const mk = (rows: Row[], levelShifts: number[] = []): Stitched => ({
  rows, byTs: new Map(rows.map((r) => [r[0], r])), pools: [], rejected: { reserve: 0, quote: 0, noHistory: 0 }, counts: { hoursPrinted: 0, outlierDrops: 0, transientDrops: 0 }, levelShifts,
});
const row = (t: number, px: number, lag = 0): Row => [t, px, lag ? 0 : 100, lag ? -1 : 10, lag, lag ? 0 : 2];
const sol: [number, number][] = [[w.F - 600, 120], [w.A, 130]];

describe("calendar facts used by the gates (14 Dec 2026, EST)", () => {
  it("F, A, open, O", () => {
    expect(new Date(w.F * 1000).toISOString()).toBe("2026-12-11T21:00:00.000Z");
    expect(new Date(w.A * 1000).toISOString()).toBe("2026-12-13T22:00:00.000Z");
    expect(new Date(w.open * 1000).toISOString()).toBe("2026-12-14T14:30:00.000Z");
    expect(new Date(w.O * 1000).toISOString()).toBe("2026-12-14T15:00:00.000Z");
  });
});

describe("callSide", () => {
  it("SOL(t) is the last point at or before t within the stale gate", () => {
    expect(solAt(sol, w.F, 180)).toBe(120);
    expect(solAt(sol, w.F - 3600, 180)).toBeNull();
    expect(solAt([[w.A - 181 * 60, 1]], w.A, 180)).toBeNull();
  });
  it("passes with fresh F and A; stale-A over 180 min fails", () => {
    expect(callSide(mk([row(w.F, 100), row(w.A, 101)]), sol, w, c).ok).toBe(true);
    const s = callSide(mk([row(w.F, 100), row(w.A, 101, 240)]), sol, w, c);
    expect(s.ok).toBe(false);
    expect(s.reasons).toEqual(["stale-A"]);
  });
  it("a level shift inside (F, A] excludes the call", () => {
    expect(callSide(mk([row(w.F, 100), row(w.A, 101)], [w.F + 5 * H]), sol, w, c).reasons).toEqual(["level-shift"]);
  });
});

describe("outcome ladder + O gate (HUMAN-TODO 20)", () => {
  it("a fresh print at O counts: no substitution", () => {
    const o = outcomeSide(mk([row(w.O, 102)]), w, c);
    expect([o.ok, o.oUsed, o.substituted]).toEqual([true, w.O, false]);
  });
  it("O carried 60 min (last print ended 14:00, before the 14:30 bell) fails the O gate → 16:00 with a fresh print", () => {
    const o = outcomeSide(mk([row(w.O, 102, 60), row(w.O + H, 103)]), w, c);
    expect(o.tried[0].why).toBe("pre-open-print");
    expect([o.ok, o.oUsed, o.substituted, o.pO]).toEqual([true, w.O + H, true, 103]);
  });
  it("at 16:00 a 60-min lag is allowed (last print's candle ended 15:00, after the bell): 60 ≤ 90", () => {
    const o = outcomeSide(mk([row(w.O, 102, 60), row(w.O + H, 102, 60)]), w, c);
    expect(o.oUsed).toBe(w.O + H);
  });
  it("nothing usable through O + 2 h → outcome unavailable, never another source", () => {
    const o = outcomeSide(mk([row(w.O, 1, 60), row(w.O + H, 1, 120), row(w.O + 2 * H, 1, 180)]), w, c);
    expect(o.ok).toBe(false);
    expect(o.reason).toBe("outcome-unavailable:pre-open-print,pre-open-print,pre-open-print");
  });
  it("a level shift between A and the outcome hour moves down the ladder", () => {
    const o = outcomeSide(mk([row(w.O, 102), row(w.O + H, 102), row(w.O + 2 * H, 102)], [w.O]), w, c);
    expect(o.ok).toBe(false);
    expect(o.tried.map((x) => x.why)).toEqual(["level-shift", "level-shift", "level-shift"]);
  });
});
