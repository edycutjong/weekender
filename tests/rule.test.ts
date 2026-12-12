// The rule engine on a SYNTHETIC test-only world with known answers (tests/helpers/synth.ts), plus the walk-forward invariants (3).
import { describe, expect, it } from "vitest";
import { buildWorld, handModel, synthRule, TRUE, SYN_TICKERS } from "./helpers/synth.ts";
import { runRule, betaDark, snapBps } from "../lib/rule.ts";
import { makeProvider } from "../lib/rawstore.ts";
import { stitchParams } from "../lib/ruleConstants.ts";
import { HOUR, type RawPool } from "../lib/stitch.ts";
import type { Ticker } from "../lib/tickers.ts";

const rule = synthRule();
const c = rule.constants;
const world = buildWorld();
const run = (pools: Map<Ticker, RawPool[]>, upto?: number) =>
  runRule({ rule, weekends: world.weekends, sol: world.sol, series: makeProvider(pools, stitchParams(c)), tickers: SYN_TICKERS }, upto);
const calls = run(world.pools);
const last = calls.at(-1)!;

describe("rule engine (synthetic test-only world)", () => {
  it("β_dark recovers the true slope once ≥ 80 windows exist, and not before", () => {
    const firstBeta = calls.findIndex((x) => x.items.some((it) => it.beta !== null));
    // Hand count: the weekend of Sun 6 Jul 2025 (Fri 4 Jul holiday; last session Thu 3 Jul, early close) has 12 dark windows, the others 7,
    // so 10 × 7 + 12 = 82 ≥ 80 windows exist after 11 weekends.
    expect(world.weekends.slice(0, 11).map((w) => w.windows.length)).toEqual([7, 12, 7, 7, 7, 7, 7, 7, 7, 7, 7]);
    expect(firstBeta).toBe(11);
    for (const it of last.items) {
      expect(it.beta!).toBeCloseTo(TRUE.beta[it.ticker], 9);
      expect(it.betaWindows).toBeGreaterThanOrEqual(c.betaDark.minWindows);
    }
  });

  it("warm-up: no call before rows exist from ≥ 13 earlier weekends", () => {
    const firstFit = calls.findIndex((x) => x.ahat !== null);
    expect(calls[firstFit].fitWeekends).toBe(13);
    expect(calls[firstFit - 1].fitReason).toMatch(/^fit-warmup:12<13$/);
    expect(firstFit).toBe(24); // β at 11, rows 11…23 (13 weekends) feed the fit, first call at the 25th weekend
  });

  it("â and ĉ recover the true two-part coefficients; b̂₂ is the one-regressor fit", () => {
    expect(last.ahat!).toBeCloseTo(TRUE.a, 9);
    expect(last.chat!).toBeCloseTo(TRUE.c, 9);
    expect(last.b2hat).not.toBeNull();
  });

  it("the call equals the hand computation from the generator's own numbers", () => {
    for (const it of last.items) {
      const h = handModel(world, it.ticker, last.weekend);
      expect(it.rBps!).toBeCloseTo(h.r, 6);
      expect(it.sBps!).toBeCloseTo(h.s, 6);
      expect(it.restBps!).toBeCloseTo(h.rest, 6);
      expect(it.model!).toBeCloseTo(h.model, 6);
      expect(it.status).toBe(Math.abs(h.model) < 20 ? "abstain" : "call");
    }
  });

  it("band: built from ≥ 20 recursive residuals; zero residuals give a zero-width band around the model", () => {
    expect(last.residuals).toBeGreaterThanOrEqual(c.band.minResiduals);
    for (const it of last.items) { expect(it.lo!).toBeCloseTo(it.model!, 6); expect(it.hi!).toBeCloseTo(it.model!, 6); }
    const firstBand = calls.findIndex((x) => x.q !== null);
    expect(calls[firstBand - 1].residuals).toBeLessThan(c.band.minResiduals);
  });

  it("the outcome reproduces the generator's snap (S = a·s + c·(r − s))", () => {
    const w = last.weekend;
    for (const it of last.items) {
      const prov = makeProvider(world.pools, stitchParams(c));
      const o = snapBps((u) => prov(it.ticker, u), w, it.pA!, c);
      expect(o.ok).toBe(true);
      expect(o.S!).toBeCloseTo(handModel(world, it.ticker, w).model, 6);
    }
  });
});

describe("protocol invariant 3: walk-forward, no leak", () => {
  const perturbAfter = (cut: number, factor: number) =>
    new Map([...world.pools].map(([t, ps]) => [t, ps.map((p) => ({ ...p, ohlcv: p.ohlcv.map((k) => (k[0] + HOUR > cut ? [k[0], k[1] * factor, k[2] * factor, k[3] * factor, k[4] * factor, k[5]] : k)) }))]));

  it("changing every candle that ends after the anchor leaves that weekend's call unchanged", () => {
    const i = world.weekends.length - 3;
    const A = world.weekends[i].A;
    const base = run(world.pools, i)[i];
    const pert = run(perturbAfter(A, 1.07), i)[i];
    expect(pert.ahat).toBe(base.ahat);
    expect(pert.items.map((x) => x.model)).toEqual(base.items.map((x) => x.model));
    expect(pert.items.map((x) => [x.lo, x.hi])).toEqual(base.items.map((x) => [x.lo, x.hi]));
  });

  it("the [A, A + 1 h) candle cannot change the call, even when it would make the A candle a transient", () => {
    const i = world.weekends.length - 1;
    const A = world.weekends[i].A;
    const spike = (nextFactor: number) => new Map([...world.pools].map(([t, ps]) => [t, ps.map((p) => ({
      ...p, ohlcv: p.ohlcv.map((k) => {
        if (k[0] + HOUR === A) return [k[0], k[1] * 1.3, k[2] * 1.3, k[3] * 1.3, k[4] * 1.3, k[5]]; // the candle ending at A jumps 30%
        if (k[0] === A) return [k[0], k[1] * nextFactor, k[2] * nextFactor, k[3] * nextFactor, k[4] * nextFactor, k[5]]; // [A, A+1h)
        return k;
      }),
    }))]));
    const a = run(spike(1.3), i)[i]; // next candle also up: the A candle is not a transient
    const b = run(spike(1.0), i)[i]; // next candle back down: the A candle WOULD be a transient if the stitcher could see it
    expect(b.items.map((x) => x.pA)).toEqual(a.items.map((x) => x.pA));
    expect(b.items.map((x) => x.model)).toEqual(a.items.map((x) => x.model));
  });

  it("β and b̂ separately: future data does not move β_dark or (â, ĉ, b̂₂) of an earlier weekend", () => {
    const i = 30;
    const base = run(world.pools, i)[i];
    const pert = run(perturbAfter(world.weekends[i].A, 0.8), i)[i];
    expect(pert.items.map((x) => x.beta)).toEqual(base.items.map((x) => x.beta));
    expect([pert.ahat, pert.chat, pert.b2hat]).toEqual([base.ahat, base.chat, base.b2hat]);
  });
});

describe("betaDark lookback (hand-built window counts)", () => {
  const win = (n: number, rS = 0.01, rT = 0.005) => Array.from({ length: n }, (_, k) => ({ a: k, b: k + 1, rS, rT }));
  it("13 weekends × 5 windows = 65 < 80: extends one weekend at a time to 16 (80 windows)", () => {
    const ws = Array.from({ length: 20 }, () => win(5));
    const b = betaDark(ws, 20, c);
    expect(b.windows).toBe(80);
    expect(b.weekends).toBe(16);
    expect(b.beta).toBeCloseTo(0.5, 12);
  });
  it("still short at 20 weekends: no β (excluded, live NO CALL)", () => {
    const ws = Array.from({ length: 25 }, () => win(3));
    const b = betaDark(ws, 25, c);
    expect(b.beta).toBeNull();
    expect(b.windows).toBe(60);
    expect(b.weekends).toBe(20);
  });
  it("uses 13 weekends even when 80 windows are reached earlier", () => {
    const ws = Array.from({ length: 20 }, () => win(9));
    expect(betaDark(ws, 20, c).weekends).toBe(13);
  });
});

describe("SOL after the anchor cannot move the call", () => {
  it("perturbing every SOL point after A leaves the call unchanged", () => {
    const i = world.weekends.length - 2;
    const A = world.weekends[i].A;
    const solP = world.sol.map(([t, p]) => [t, t > A ? p * 1.5 : p] as [number, number]);
    const base = runRule({ rule, weekends: world.weekends, sol: world.sol, series: makeProvider(world.pools, stitchParams(c)), tickers: SYN_TICKERS }, i)[i];
    const pert = runRule({ rule, weekends: world.weekends, sol: solP, series: makeProvider(world.pools, stitchParams(c)), tickers: SYN_TICKERS }, i)[i];
    expect(pert.items.map((x) => [x.model, x.lo, x.hi, x.beta])).toEqual(base.items.map((x) => [x.model, x.lo, x.hi, x.beta]));
  });
});
