// Hand-computed fixtures for lib/stats.ts (arithmetic shown in each comment, not snapshots of the code's own output).
import { describe, expect, it } from "vitest";
import { median, mulberry32, olsOrigin, quantile, sd, wlsOrigin1, wlsOrigin2 } from "../lib/stats.ts";

describe("stats (hand-computed)", () => {
  it("OLS through the origin: x=[1,2,3], y=[2,4,7] → Σxy/Σx² = 31/14", () => {
    expect(olsOrigin([1, 2, 3], [2, 4, 7])).toBeCloseTo(31 / 14, 14);
    expect(olsOrigin([0, 0], [1, 2])).toBeNaN();
  });
  it("WLS through the origin, one regressor: x=[1,2], y=[1,3], w=[1,2] → (1+12)/(1+8) = 13/9", () => {
    expect(wlsOrigin1([1, 2], [1, 3], [1, 2])).toBeCloseTo(13 / 9, 14);
  });
  it("WLS through the origin, two regressors: [2 1;1 2][a;c] = [6;7] → a = 5/3, c = 8/3", () => {
    const r = wlsOrigin2([1, 0, 1], [0, 1, 1], [2, 3, 4], [1, 1, 1])!;
    expect(r.a).toBeCloseTo(5 / 3, 14);
    expect(r.c).toBeCloseTo(8 / 3, 14);
  });
  it("WLS two regressors with weights: doubling every weight leaves the solution unchanged", () => {
    const a = wlsOrigin2([1, 2, 3, 1], [2, 1, 0, 3], [1, 2, 2, 4], [1, 1, 1, 1])!;
    const b = wlsOrigin2([1, 2, 3, 1], [2, 1, 0, 3], [1, 2, 2, 4], [2, 2, 2, 2])!;
    expect(b.a).toBeCloseTo(a.a, 14);
    expect(b.c).toBeCloseTo(a.c, 14);
  });
  it("WLS two regressors: collinear regressors are singular → null", () => {
    expect(wlsOrigin2([1, 2, 3], [2, 4, 6], [1, 2, 3], [1, 1, 1])).toBeNull();
  });
  it("sample sd (n − 1): [2,4,4,4,5,5,7,9] → √(32/7)", () => {
    expect(sd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(Math.sqrt(32 / 7), 14);
    expect(sd([1])).toBeNaN();
  });
  it("median, odd and even", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
  it("quantile type 7: 1…10 → q0.1 = 1.9, q0.9 = 9.1 (h = (n−1)q)", () => {
    const xs = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
    expect(quantile(xs, 0.1)).toBeCloseTo(1.9, 14);
    expect(quantile(xs, 0.9)).toBeCloseTo(9.1, 14);
    expect(quantile([5], 0.9)).toBe(5);
  });
  it("seeded PRNG reproduces bit for bit and stays in [0, 1)", () => {
    const a = mulberry32(20261213), b = mulberry32(20261213);
    const xs = Array.from({ length: 1000 }, () => a());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
  });
});
