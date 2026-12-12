// Build the sealed call: the input snapshot (every raw candle ≤ A of every primary-candidate pool, and every SOL point ≤ A), the rule run on
// exactly that snapshot, and the canonical call JSON. Re-running runRule on a decompressed snapshot reproduces the call (verify_offline).
import { gzipSync, gunzipSync } from "node:zlib";
import { weekendsBetween, sundayOfBlock, type Weekend } from "./calendar.ts";
import { HOUR, type RawPool } from "./stitch.ts";
import { runRule, type WeekendCall } from "./rule.ts";
import { makeProvider, primaryCandidates } from "./rawstore.ts";
import { stitchParams, type LoadedRule } from "./ruleConstants.ts";
import { canonical, sha256Hex, type CallJson } from "./canonical.ts";
import type { SolPts } from "./quality.ts";
import type { Ticker } from "./tickers.ts";

export const FIRST_SUNDAY = "2025-06-29"; // the first Sunday after the xStocks launch (30 Jun 2025)

export interface Snapshot {
  v: 1; ruleHash: string; blockId: string; asOf: number;
  pools: Record<string, RawPool[]>; // per ticker, sorted by address; ohlcv rows with candle END ≤ asOf
  sol: SolPts; // points ≤ asOf
}

const iso = (s: number) => new Date(s * 1000).toISOString().replace(".000Z", "Z");

export function weekendsThrough(blockId: string): Weekend[] {
  const sunday = sundayOfBlock(blockId);
  return weekendsBetween(FIRST_SUNDAY, sunday);
}

/** Cut the raw store at the anchor. Only pools that can pass the primary quote + reserve gates are kept (the rest can never enter the call). */
export function makeSnapshot(rule: LoadedRule, blockId: string, asOf: number, raw: Map<Ticker, RawPool[]>, sol: SolPts): Snapshot {
  const pools: Record<string, RawPool[]> = {};
  for (const t of rule.constants.tickers) {
    pools[t] = primaryCandidates(raw.get(t) ?? [], rule.constants)
      .map((p) => ({ addr: p.addr, quote: p.quote, side: p.side, reserveUsd: p.reserveUsd, dex: p.dex, createdAt: p.createdAt, ohlcv: p.ohlcv.filter((k) => k[0] + HOUR <= asOf) }))
      .sort((a, b) => (a.addr < b.addr ? -1 : 1));
  }
  return { v: 1, ruleHash: rule.sha256, blockId, asOf, pools, sol: sol.filter(([t]) => t <= asOf) };
}

/** The snapshot's bytes (JSON) and their sha256: inputsSha256 binds these exact bytes; the .gz file is only their transport. */
export function snapshotBytes(s: Snapshot) {
  const json = JSON.stringify(s);
  return { json, sha256: sha256Hex(json), gz: gzipSync(Buffer.from(json, "utf8"), { level: 9 }) };
}
export const readSnapshotGz = (buf: Buffer): { snap: Snapshot; sha256: string } => {
  const json = gunzipSync(buf).toString("utf8");
  return { snap: JSON.parse(json), sha256: sha256Hex(json) };
};

/** Run the rule on a snapshot only. The last weekend in the list is the block being called. */
export function callFromSnapshot(rule: LoadedRule, snap: Snapshot): { calls: WeekendCall[]; weekends: Weekend[] } {
  if (snap.ruleHash !== rule.sha256) throw new Error(`snapshot was cut under rule ${snap.ruleHash.slice(0, 8)}, not ${rule.hash8}`);
  const weekends = weekendsThrough(snap.blockId);
  if (weekends.at(-1)!.A !== snap.asOf) throw new Error("snapshot asOf is not the block's anchor");
  const raw = new Map(Object.entries(snap.pools) as [Ticker, RawPool[]][]);
  const calls = runRule({ rule, weekends, sol: snap.sol, series: makeProvider(raw, stitchParams(rule.constants)) });
  return { calls, weekends };
}

/**
 * The call JSON, already at canonical precision (parse(canonical(x))): the in-memory object, the stored file and any re-read are the same
 * numbers, so memoBody() rounds the same 0.1-bps values everywhere (a 12.46 that became 12.5 on disk cannot flip a whole-bps digit).
 */
export function toCallJson(rule: LoadedRule, wc: WeekendCall, o: { builtAt: number; cluster: CallJson["cluster"]; replay: boolean; inputsSha256: string; blockId: string }): CallJson {
  const w = wc.weekend;
  const call: CallJson = {
    v: 1, ruleHash: rule.sha256, blockId: o.blockId, anchorUtc: iso(w.A), openUtc: iso(w.open), outcomeUtc: iso(w.O),
    builtAtUtc: iso(o.builtAt), builtLagMin: Math.round((o.builtAt - w.A) / 60), cluster: o.cluster, replay: o.replay, inputsSha256: o.inputsSha256,
    ahat: wc.ahat, chat: wc.chat, b2hat: wc.b2hat, fitRows: wc.fitRows, fitWeekends: wc.fitWeekends, residuals: wc.residuals,
    q10: wc.q?.[0] ?? null, q90: wc.q?.[1] ?? null,
    items: wc.items.map((it) => ({
      ticker: it.ticker, status: it.status, reason: it.reason, pF: it.pF, pA: it.pA, rBps: it.rBps, rSolBps: it.rSolBps, beta: it.beta,
      betaWindows: it.betaWindows, betaWeekends: it.betaWeekends, sBps: it.sBps, restBps: it.restBps, sigma: it.sigma, model: it.model,
      shat: it.shat, lo: it.lo, hi: it.hi, floorBps: it.floorBps,
    })),
  };
  return JSON.parse(canonical(call));
}
