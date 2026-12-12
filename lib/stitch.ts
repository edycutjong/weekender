// Stitch many pools' hourly candles into one hourly series per ticker, on the one clock:
// a row at t is the volume-weighted CLOSE of candles covering [t − 1 h, t) (CoinGecko labels a candle by its START, spike.ts).
// Gates (provisional constants, frozen in RULE.md at the end of P1b): pool admission (quote side, reserve, minimum history),
// 2% cross-pool outlier rejection when ≥ 3 pools print, > 25% transient-jump rejection, stale carry with staleLagMin,
// and level-shift detection (> 20% jump whose 24 h medians either side differ by > 15%).
export const HOUR = 3600;

export interface RawPool {
  addr: string; quote: "USDC" | "USDT" | "SOL" | "OTHER"; side: "base" | "quote"; reserveUsd: number; dex: string; createdAt: string;
  ohlcv: number[][]; // [labelStart, o, h, l, c, volUsd], ascending
}

export interface StitchParams {
  series: "primary" | "all";
  minReserveUsd: number; // 20,000
  minHistoryHours: number; // 336 = 14 days after a pool's first candle
  outlierPct: number; // 2 (%), applied when ≥ 3 pools print
  transientJumpPct: number; // 25 (%)
  levelShiftJumpPct: number; // 20 (%)
  levelShiftMedianPct: number; // 15 (%)
}

export const DEFAULT_PARAMS: StitchParams = {
  series: "primary", minReserveUsd: 20_000, minHistoryHours: 336, outlierPct: 2, transientJumpPct: 25, levelShiftJumpPct: 20, levelShiftMedianPct: 15,
};

/** [tsEnd, close, volUsd, noiseBps (−1 = none), staleLagMin, nPools] */
export type Row = [number, number, number, number, number, number];

export interface Stitched {
  rows: Row[];
  byTs: Map<number, Row>;
  pools: { addr: string; quote: string; reserveUsd: number; admittedFrom: number; candles: number }[];
  rejected: { reserve: number; quote: number; noHistory: number };
  counts: { hoursPrinted: number; outlierDrops: number; transientDrops: number };
  levelShifts: number[]; // tsEnd of hours where the series breaks
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function admitPools(raw: RawPool[], p: StitchParams) {
  const rejected = { reserve: 0, quote: 0, noHistory: 0 };
  const ok: (RawPool & { admittedFrom: number })[] = [];
  for (const r of raw) {
    const quoteOk = p.series === "primary" ? r.quote === "USDC" || r.quote === "USDT" : r.quote !== "OTHER";
    if (!quoteOk) { rejected.quote++; continue; }
    if (r.reserveUsd < p.minReserveUsd) { rejected.reserve++; continue; }
    if (!r.ohlcv.length) { rejected.noHistory++; continue; }
    const admittedFrom = r.ohlcv[0][0] + p.minHistoryHours * HOUR; // label start of the first admitted candle
    if (r.ohlcv.at(-1)![0] < admittedFrom) { rejected.noHistory++; continue; }
    ok.push({ ...r, admittedFrom });
  }
  return { ok, rejected };
}

/** Drop single-candle spikes in one pool: > X% away from both neighbours while the neighbours agree within X%. */
function dropTransients(c: number[][], pct: number): { kept: number[][]; dropped: number } {
  const x = pct / 100;
  const kept: number[][] = [];
  let dropped = 0;
  for (let i = 0; i < c.length; i++) {
    const prev = c[i - 1]?.[4], next = c[i + 1]?.[4], cur = c[i][4];
    if (prev && next && Math.abs(cur / prev - 1) > x && Math.abs(cur / next - 1) > x && Math.abs(next / prev - 1) <= x) { dropped++; continue; }
    if (!(cur > 0)) { dropped++; continue; }
    kept.push(c[i]);
  }
  return { kept, dropped };
}

/**
 * Stitch on the one clock. `untilTs` truncates BEFORE any gate runs: a candle ending after `untilTs` never exists for the stitcher, so the
 * transient gate (which looks at a candle's neighbours) and the level-shift medians cannot see past it (protocol invariant 3, intra-hour).
 * `onlyPools` restricts admission to a recorded pool set (score.ts reuses the pools the sealed call used).
 */
export function stitch(raw: RawPool[], p: StitchParams = DEFAULT_PARAMS, untilTs?: number, onlyPools?: Set<string>): Stitched {
  const src = untilTs === undefined ? raw : raw.map((r) => ({ ...r, ohlcv: r.ohlcv.filter((c) => c[0] + HOUR <= untilTs) }));
  const { ok, rejected } = admitPools(onlyPools ? src.filter((r) => onlyPools.has(r.addr)) : src, p);
  let transientDrops = 0;
  const byHour = new Map<number, { c: number; h: number; l: number; v: number }[]>();
  for (const pool of ok) {
    const { kept, dropped } = dropTransients(pool.ohlcv, p.transientJumpPct);
    transientDrops += dropped;
    for (const k of kept) {
      if (k[0] < pool.admittedFrom) continue;
      const end = k[0] + HOUR; // candle END on the one clock
      if (untilTs !== undefined && end > untilTs) continue;
      const arr = byHour.get(end) ?? [];
      arr.push({ c: k[4], h: k[2], l: k[3], v: k[5] });
      byHour.set(end, arr);
    }
  }
  const hours = [...byHour.keys()].sort((a, b) => a - b);
  const rows: Row[] = [];
  let outlierDrops = 0;
  if (hours.length) {
    const first = hours[0], last = untilTs !== undefined ? Math.floor(untilTs / HOUR) * HOUR : hours.at(-1)!;
    let prevClose = NaN, lastPrint = NaN;
    for (let t = first; t <= last; t += HOUR) {
      let prints = byHour.get(t);
      if (prints && prints.length >= 3) {
        const med = median(prints.map((q) => q.c));
        const kept = prints.filter((q) => Math.abs(q.c / med - 1) <= p.outlierPct / 100);
        outlierDrops += prints.length - kept.length;
        prints = kept;
      }
      if (prints && prints.length) {
        const vol = prints.reduce((s, q) => s + q.v, 0);
        const close = vol > 0 ? prints.reduce((s, q) => s + q.v * q.c, 0) / vol : prints.reduce((s, q) => s + q.c, 0) / prints.length;
        const noise = prints.length >= 2
          ? ((Math.max(...prints.map((q) => q.c)) - Math.min(...prints.map((q) => q.c))) / median(prints.map((q) => q.c))) * 1e4
          : ((prints[0].h - prints[0].l) / prints[0].c) * 1e4;
        rows.push([t, close, vol, noise, 0, prints.length]);
        prevClose = close;
        lastPrint = t;
      } else if (!Number.isNaN(prevClose)) {
        rows.push([t, prevClose, 0, -1, (t - lastPrint) / 60, 0]);
      }
    }
  }
  // Level shifts on the stitched series (printed hours only).
  const levelShifts: number[] = [];
  const printed = rows.filter((r) => r[5] > 0);
  for (let i = 1; i < printed.length; i++) {
    const jump = Math.abs(printed[i][1] / printed[i - 1][1] - 1);
    if (jump <= p.levelShiftJumpPct / 100) continue;
    const t = printed[i][0];
    const before = printed.filter((r) => r[0] < t && r[0] >= t - 24 * HOUR).map((r) => r[1]);
    const after = printed.filter((r) => r[0] >= t && r[0] < t + 24 * HOUR).map((r) => r[1]);
    if (before.length && after.length && Math.abs(median(after) / median(before) - 1) > p.levelShiftMedianPct / 100) levelShifts.push(t);
  }
  return {
    rows, byTs: new Map(rows.map((r) => [r[0], r])),
    pools: ok.map((q) => ({ addr: q.addr, quote: q.quote, reserveUsd: q.reserveUsd, admittedFrom: q.admittedFrom, candles: q.ohlcv.length })),
    rejected, counts: { hoursPrinted: printed.length, outlierDrops, transientDrops }, levelShifts,
  };
}

/** Price at t (candle end) if its stale lag ≤ maxStaleMin, else null. */
export function priceAt(s: Stitched, t: number, maxStaleMin = 180): Row | null {
  const r = s.byTs.get(t);
  return r && r[4] <= maxStaleMin ? r : null;
}
