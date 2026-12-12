// The local raw store (data/raw/, gitignored, re-created by scripts/fetch.ts) and the live top-up used at seal and score time.
// Top-up re-fetches the newest hours of every pool that can pass the primary gates (quote + reserve), plus SOL/USD, and merges them
// into the store: a re-fetched candle overwrites the stored one with the same label, so a revision is visible to the stability check.
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { CoinGecko } from "./cg.ts";
import { TICKERS, type Ticker } from "./tickers.ts";
import { stitch, HOUR, type RawPool, type Stitched, type StitchParams } from "./stitch.ts";
import type { SolPts } from "./quality.ts";
import type { RuleConstants } from "./ruleConstants.ts";

export const RAW = "data/raw";

export function loadPools(t: Ticker, dir = RAW): RawPool[] {
  const d = `${dir}/ohlcv/${t}`;
  return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(`${d}/${f}`, "utf8"))) : [];
}

export function loadSol(dir = RAW): SolPts {
  return JSON.parse(readFileSync(`${dir}/sol.json`, "utf8")).prices.map(([ms, p]: number[]) => [Math.floor(ms / 1000), p] as [number, number]);
}

/** Pools that can enter the primary series (quote side + reserve); the other pools are never fetched at seal time. */
export const primaryCandidates = (pools: RawPool[], c: RuleConstants) =>
  pools.filter((p) => c.pools.primaryQuotes.includes(p.quote) && p.reserveUsd >= c.pools.minReserveUsd);

/** A cached series provider over in-memory raw pools: series(t, until) = stitch truncated at `until`. */
export function makeProvider(raw: Map<Ticker, RawPool[]>, params: StitchParams, onlyPools?: Map<Ticker, Set<string>>) {
  const cache = new Map<string, Stitched>();
  return (t: Ticker, until: number): Stitched => {
    const k = `${t}@${until}`;
    let s = cache.get(k);
    if (!s) { s = stitch(raw.get(t) ?? [], params, until, onlyPools?.get(t)); cache.set(k, s); }
    return s;
  };
}

export interface TopupLog { calls: number; pools: number; merged: number; changed: number; solPoints: number; at: string }

/**
 * Fetch the newest `hours` hourly candles (≤ 1000) up to `beforeTs` for every primary-candidate pool, and SOL/USD over the same span.
 * Writes the merged pool files back to data/raw/ and returns what changed (a changed candle = same label, different OHLCV).
 */
export async function topup(cg: CoinGecko, c: RuleConstants, tickers: Ticker[], beforeTs: number, hours: number, dir = RAW): Promise<TopupLog> {
  const log: TopupLog = { calls: 0, pools: 0, merged: 0, changed: 0, solPoints: 0, at: new Date().toISOString() };
  const limit = Math.min(1000, Math.max(1, hours));
  for (const t of tickers) {
    const info = TICKERS.find((x) => x.ticker === t)!;
    for (const p of primaryCandidates(loadPools(t, dir), c)) {
      const r = await cg.get(`/onchain/networks/solana/pools/${p.addr}/ohlcv/hour`, { aggregate: 1, limit, currency: "usd", token: info.mint, before_timestamp: beforeTs });
      log.calls++; log.pools++;
      const byLabel = new Map(p.ohlcv.map((x) => [x[0], x]));
      for (const k of (r.data?.attributes?.ohlcv_list ?? []) as number[][]) {
        const old = byLabel.get(k[0]);
        if (old && old.some((v, i) => v !== k[i])) log.changed++;
        if (!old) log.merged++;
        byLabel.set(k[0], k);
      }
      const ohlcv = [...byLabel.values()].sort((a, b) => a[0] - b[0]);
      writeFileSync(`${dir}/ohlcv/${t}/${p.addr}.json`, JSON.stringify({ ...p, ohlcv, toppedUpAt: log.at }));
    }
  }
  // SOL/USD: market_chart/range over ≥ 3 days (CoinGecko returns 5-minute points for ranges under a day, hourly from 1 to 90 days), merged
  // by timestamp. Only hour-aligned points are kept, the same grid as the stored history; the trailing "now" point is dropped.
  const solFile = `${dir}/sol.json`;
  const sol = JSON.parse(readFileSync(solFile, "utf8"));
  const pts = new Map<number, number>(sol.prices.map(([ms, p]: number[]) => [ms, p]));
  const from = beforeTs - Math.max(hours, 72) * HOUR;
  const r = await cg.get(`/coins/solana/market_chart/range`, { vs_currency: "usd", from, to: beforeTs + HOUR });
  log.calls++;
  for (const [ms, p] of (r.prices ?? []) as number[][]) {
    if (ms % (HOUR * 1000) !== 0) continue;
    const old = pts.get(ms);
    if (old !== undefined && old !== p) log.changed++;
    pts.set(ms, p); log.solPoints++;
  }
  writeFileSync(solFile, JSON.stringify({ ...sol, prices: [...pts.entries()].sort((a, b) => a[0] - b[0]), toppedUpAt: log.at }));
  return log;
}
