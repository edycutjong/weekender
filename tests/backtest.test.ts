// E1b: the backtest library. Hand-computed statistics, the pre-stated headline switch, and the whole backtest on the SYNTHETIC
// test-only world (tests/helpers/synth.ts) where the true return coefficients are known. No real data here; no synthetic data elsewhere.
import { describe, expect, it } from "vitest";
import { clusterBootstrap, percentileCI, wls, wlsOrigin2 } from "../lib/stats.ts";
import { backtest, headlineSwitch, kappaCsv, kappaFit, runSeries, stableJson, type BacktestFixture } from "../lib/backtest.ts";
import { runRule } from "../lib/rule.ts";
import { makeProvider } from "../lib/rawstore.ts";
import { stitchParams } from "../lib/ruleConstants.ts";
import { isoWeekId } from "../lib/calendar.ts";
import { buildWorld, handModel, synthRule, TRUE, SYN_TICKERS } from "./helpers/synth.ts";

describe("bootstrap and fits (hand-computed)", () => {
  it("cluster bootstrap keeps clusters whole: clusters [1,1] and [2,2,2] → every replicate sum is 4, 8 or 12", () => {
    const { reps, dropped } = clusterBootstrap([[1, 1], [2, 2, 2]], (rs) => rs.reduce((s, x) => s + x, 0), 500, 42);
    expect(dropped).toBe(0);
    expect(new Set(reps)).toEqual(new Set([4, 8, 12]));
  });
  it("cluster bootstrap is seeded: same seed → identical replicates, other seed → different", () => {
    const cl = [[1], [5], [9], [13], [2]];
    const f = (s: number) => clusterBootstrap(cl, (rs) => rs.reduce((a, x) => a + x, 0) / rs.length, 200, s).reps;
    expect(f(20261213)).toEqual(f(20261213));
    expect(f(20261213)).not.toEqual(f(1));
  });
  it("non-finite replicates are counted as dropped, never replaced", () => {
    const { reps, dropped } = clusterBootstrap([[0], [1]], (rs) => (rs.every((x) => x === 0) ? NaN : 1), 400, 3);
    expect(reps.length + dropped).toBe(400);
    expect(dropped).toBeGreaterThan(0); // P(both draws = cluster 0) = 1/4
  });
  it("95% percentile interval, type 7: reps 1…1001 → [26, 976] (h = 1000 × 0.025 = 25 → 26)", () => {
    const [lo, hi] = percentileCI(Array.from({ length: 1001 }, (_, i) => i + 1));
    expect(lo).toBeCloseTo(26, 9); expect(hi).toBeCloseTo(976, 9);
  });
  it("wls with an intercept recovers y = 1 + 2·x1 + 3·x2 exactly; duplicate columns are singular", () => {
    const X = [[1, 0, 1], [1, 1, 0], [1, 2, 5], [1, 3, 1], [1, -1, 2]];
    const y = X.map((r) => 1 + 2 * r[1] + 3 * r[2]);
    const b = wls(X, y, [1, 2, 1, 3, 1])!;
    expect(b[0]).toBeCloseTo(1, 10); expect(b[1]).toBeCloseTo(2, 10); expect(b[2]).toBeCloseTo(3, 10);
    expect(wls(X.map((r) => [r[1], r[1]]), y, [1, 1, 1, 1, 1])).toBeNull();
  });
  it("wls without an intercept = the closed-form two-regressor WLS the rule uses", () => {
    const x1 = [1, 2, -1, 3], x2 = [0.5, -1, 2, 1], y = [3, -1, 4, 2], w = [1, 0.5, 2, 1];
    const g = wls(x1.map((v, i) => [v, x2[i]]), y, w)!, h = wlsOrigin2(x1, x2, y, w)!;
    expect(g[0]).toBeCloseTo(h.a, 12); expect(g[1]).toBeCloseTo(h.c, 12);
  });
  it("kappaFit: S = −0.4·s − 0.1·(r − s) exactly → κ = 0.4, κ_rest = 0.1; weight shares sum to 1 and follow 1/σ²", () => {
    const rows = [
      { ticker: "SPYx", sBps: 10, restBps: 5 }, { ticker: "SPYx", sBps: -20, restBps: 8 }, { ticker: "SPYx", sBps: 30, restBps: -4 },
      { ticker: "NVDAx", sBps: 100, restBps: -50 }, { ticker: "NVDAx", sBps: -80, restBps: 90 }, { ticker: "NVDAx", sBps: 60, restBps: 20 },
    ].map((r) => ({ ...r, ticker: r.ticker as "SPYx" | "NVDAx", S: -0.4 * r.sBps - 0.1 * r.restBps }));
    const f = kappaFit(rows)!;
    expect(-f.a).toBeCloseTo(0.4, 10); expect(-f.c).toBeCloseTo(0.1, 10);
    expect(f.weightShare.SPYx + f.weightShare.NVDAx).toBeCloseTo(1, 12);
    expect(f.weightShare.SPYx / f.weightShare.NVDAx).toBeCloseTo(f.sigma.NVDAx ** 2 / f.sigma.SPYx ** 2, 10); // 3 rows each
  });
});

describe("pre-stated headline switch (complexity.md L4)", () => {
  it("not applied only when the rule beats B0 or B2, abstains ≤ 70% and the live call does not abstain on a majority", () => {
    expect(headlineSwitch({ beatsB0: true, beatsB2: false, abstainRate: 0.5, liveMajorityAbstain: null }).switchApplied).toBe(false);
    expect(headlineSwitch({ beatsB0: true, beatsB2: false, abstainRate: 0.5, liveMajorityAbstain: null }).lead).toMatch(/pending/);
    expect(headlineSwitch({ beatsB0: false, beatsB2: true, abstainRate: 0.7, liveMajorityAbstain: false }).switchApplied).toBe(false);
  });
  it("applied when it beats neither B0 nor B2, or abstains > 70%, or the live call abstains on a majority", () => {
    expect(headlineSwitch({ beatsB0: false, beatsB2: false, abstainRate: 0.1, liveMajorityAbstain: false }).switchApplied).toBe(true);
    expect(headlineSwitch({ beatsB0: true, beatsB2: true, abstainRate: 0.71, liveMajorityAbstain: false }).switchApplied).toBe(true);
    expect(headlineSwitch({ beatsB0: true, beatsB2: true, abstainRate: 0.2, liveMajorityAbstain: true }).switchApplied).toBe(true);
  });
});

describe("backtest on the synthetic test-only world (known answers)", () => {
  const rule = synthRule();
  const c = rule.constants;
  const world = buildWorld();
  const last = world.weekends.at(-1)!;
  const fx: BacktestFixture = {
    v: 1, ruleHash: rule.sha256, lastBlock: isoWeekId(last.sunday), cutoff: last.O + 3 * 3600, cutAtUtc: "test",
    pools: Object.fromEntries(world.pools), sol: world.sol, coin: {},
  };
  const run = runSeries(rule, fx, "primary");

  it("every evaluated row's model and outcome are the rule's own call and the generator's snap", () => {
    expect(run.rows.length).toBeGreaterThan(10);
    const direct = runRule({ rule, weekends: run.weekends, sol: world.sol, series: makeProvider(world.pools, stitchParams(c)), tickers: SYN_TICKERS });
    for (const r of run.rows) {
      expect(r.model).toBe(direct[r.i].items.find((x) => x.ticker === r.ticker)!.model);
      expect(r.S).toBeCloseTo(handModel(world, r.ticker, run.weekends[r.i]).model, 6);
      expect(r.deployed).toBe(r.status === "abstain" ? 0 : r.model);
      expect(r.b1).toBeCloseTo(-r.rBps, 12);
    }
  });

  const res = backtest(rule, fx, "test-sha");
  it("κ and κ_rest recover the generator's true coefficients (κ = −a = 0.4, κ_rest = −c = 0.1)", () => {
    const k = res.kappa as any;
    expect(k.kappa.value).toBeCloseTo(-TRUE.a, 4);
    expect(k.kappaRest.value).toBeCloseTo(-TRUE.c, 4);
    expect(k.kappa.lo).toBeLessThanOrEqual(k.kappa.value); expect(k.kappa.hi).toBeGreaterThanOrEqual(k.kappa.value);
  });
  it("a noise-free world: the rule's deployed error is below B0's, B1's and B2's", () => {
    const d = res.deployedPolicy as any;
    expect(d.mae.deployed).toBeLessThan(d.mae.b0);
    expect(d.mae.deployed).toBeLessThan(d.mae.b2);
  });
  it("the result is deterministic text, and κ refitted from the CSV columns equals the headline κ", () => {
    expect(stableJson(backtest(rule, fx, "test-sha"))).toBe(stableJson(res));
    const lines = kappaCsv(res.rows).trim().split("\n");
    const h = lines[0].split(",");
    const rows = lines.slice(1).map((l) => l.split(",")).map((f) => ({ ticker: f[h.indexOf("ticker")] as any, sBps: +f[h.indexOf("sBps")], restBps: +f[h.indexOf("restBps")], S: +f[h.indexOf("S")] }));
    expect(-kappaFit(rows)!.a).toBeCloseTo((res.kappa as any).kappa.value, 6);
  });
});
