import "server-only";
import { deskMemos, explorerTx, type Cluster } from "./chain";
import { weekendFor, sundayOfBlock } from "../lib/calendar.ts";

export interface LedgerEntry {
  cluster: Cluster; signature: string; explorer: string; slot: number; blockTimeUtc: string; kind: string; blockId: string | null;
  memo: string; timing: string | null;
}
const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z");

/** Every desk memo on mainnet and devnet, newest first. A call's timing is computed against its own weekend's anchor and bell. */
export async function ledger(): Promise<{ rows: LedgerEntry[]; errors: string[] }> {
  const rows: LedgerEntry[] = [], errors: string[] = [];
  for (const cluster of ["mainnet", "devnet"] as Cluster[]) {
    try {
      for (const m of await deskMemos(cluster)) {
        let timing: string | null = null;
        if (m.parsed.kind === "call") {
          try {
            const w = weekendFor(sundayOfBlock(m.parsed.blockId));
            const lag = Math.round((m.blockTime - w.A) / 60);
            timing = m.blockTime >= w.open ? `late: after the bell (${lag} min after the anchor)` : m.blockTime > w.A + 3600 ? `before the bell, later-information cohort (+${lag} min)` : `before the bell, main cohort (+${lag} min)`;
          } catch { timing = "unknown block"; }
        }
        rows.push({
          cluster, signature: m.signature, explorer: explorerTx(m.signature, cluster), slot: m.slot, blockTimeUtc: iso(m.blockTime),
          kind: m.parsed.kind, blockId: "blockId" in m.parsed ? m.parsed.blockId : null, memo: m.memo, timing,
        });
      }
    } catch (e: any) { errors.push(`${cluster}: ${e.message}`); }
  }
  rows.sort((a, b) => b.blockTimeUtc.localeCompare(a.blockTimeUtc));
  return { rows, errors };
}
