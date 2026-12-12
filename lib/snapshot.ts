// The input snapshot of a sealed call: every raw candle ending ≤ A of every primary-candidate pool, and every SOL/USD point ≤ A.
// Pure data + IO helpers; deliberately no import of the rule engine (score.ts reads snapshots and must never reach lib/rule.ts).
import { gzipSync, gunzipSync } from "node:zlib";
import { HOUR, type RawPool } from "./stitch.ts";
import { primaryCandidates } from "./rawstore.ts";
import { sha256Hex } from "./canonical.ts";
import type { LoadedRule } from "./ruleConstants.ts";
import type { SolPts } from "./quality.ts";
import type { Ticker } from "./tickers.ts";

export interface Snapshot {
  v: 1; ruleHash: string; blockId: string; asOf: number;
  pools: Record<string, RawPool[]>; // per ticker, sorted by address; ohlcv rows with candle END ≤ asOf
  sol: SolPts; // points ≤ asOf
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

