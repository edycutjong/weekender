// Stitcher invariants on SYNTHETIC test-only candles (never shown as data): one clock, gates, stale carry, level shifts.
import { describe, expect, it } from "vitest";
import { stitch, priceAt, DEFAULT_PARAMS, HOUR, type RawPool } from "../lib/stitch.ts";

const T0 = 1_750_000_000 - (1_750_000_000 % HOUR);
const P = { ...DEFAULT_PARAMS, minHistoryHours: 0 };
function pool(addr: string, closes: (number | null)[], quote: RawPool["quote"] = "USDC", vol = 100): RawPool {
  const ohlcv = closes.flatMap((c, i) => (c === null ? [] : [[T0 + i * HOUR, c, c * 1.001, c * 0.999, c, vol]]));
  return { addr, quote, side: "base", reserveUsd: 50_000, dex: "test", createdAt: "", ohlcv };
}

describe("stitch (synthetic test-only series)", () => {
  it("a candle labelled L (its start) becomes the row at L + 1 h (candle end)", () => {
    const s = stitch([pool("a", [10, 11])], P);
    expect(s.rows[0][0]).toBe(T0 + HOUR);
    expect(s.rows[0][1]).toBe(10);
    expect(s.byTs.get(T0)).toBeUndefined();
  });
  it("volume-weighted close across pools; cross-pool spread is the noise", () => {
    const s = stitch([pool("a", [100], "USDC", 300), pool("b", [101], "USDT", 100)], P);
    expect(s.rows[0][1]).toBeCloseTo(100.25, 10);
    expect(s.rows[0][3]).toBeCloseTo(((101 - 100) / 100.5) * 1e4, 6);
    expect(s.rows[0][5]).toBe(2);
  });
  it("primary series admits USDC/USDT only; SOL-quoted pools only in the 'all' series", () => {
    expect(stitch([pool("a", [100]), pool("s", [200], "SOL")], P).rows[0][1]).toBe(100);
    expect(stitch([pool("a", [100]), pool("s", [200], "SOL")], { ...P, series: "all" }).rows[0][5]).toBe(2);
  });
  it("2% outlier rejection when ≥ 3 pools print", () => {
    const s = stitch([pool("a", [100]), pool("b", [100.5]), pool("c", [110])], P);
    expect(s.counts.outlierDrops).toBe(1);
    expect(s.rows[0][5]).toBe(2);
  });
  it("hours without a trade carry the last close with staleLagMin; priceAt enforces ≤ 3 h", () => {
    const s = stitch([pool("a", [100, null, null, null, null, 105])], P, T0 + 6 * HOUR);
    expect(s.byTs.get(T0 + 3 * HOUR)![4]).toBe(120);
    expect(priceAt(s, T0 + 4 * HOUR)).not.toBeNull(); // 180 min stale
    expect(priceAt(s, T0 + 5 * HOUR)).toBeNull(); // 240 min stale
    expect(priceAt(s, T0 + 6 * HOUR)![1]).toBe(105);
  });
  it("> 25% single-candle spike that comes back is dropped", () => {
    const s = stitch([pool("a", [100, 100, 140, 100, 100])], P);
    expect(s.counts.transientDrops).toBe(1);
    expect(s.rows.every((r) => r[1] === 100)).toBe(true);
  });
  it("a > 20% jump that persists (24 h medians differ > 15%) is a level shift", () => {
    const closes = [...Array(30).fill(100), ...Array(30).fill(50)];
    const s = stitch([pool("a", closes)], P);
    expect(s.levelShifts).toEqual([T0 + 31 * HOUR]);
  });
  it("reserve and minimum-history gates", () => {
    const thin = { ...pool("t", [100]), reserveUsd: 5_000 };
    const young = pool("y", Array(10).fill(100));
    const s = stitch([thin, young], { ...DEFAULT_PARAMS });
    expect(s.rejected.reserve).toBe(1);
    expect(s.rejected.noHistory).toBe(1);
    expect(s.rows.length).toBe(0);
  });
  it("untilTs: no row ends after the cutoff (intra-hour walk-forward)", () => {
    const s = stitch([pool("a", [100, 101, 102, 103])], P, T0 + 2 * HOUR);
    expect(Math.max(...s.rows.map((r) => r[0]))).toBe(T0 + 2 * HOUR);
  });
});
