import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DESK, deskMemos, explorerTx, getTx, txSigner, type Cluster } from "./chain";
import { weekendFor, sundayOfBlock } from "../lib/calendar.ts";

export interface LedgerEntry {
  cluster: Cluster; signature: string; explorer: string; slot: number; blockTimeUtc: string; kind: string; blockId: string | null;
  memo: string; timing: string | null; signer: string | null; signerIsDesk: boolean; score: string | null;
}

/** One-line score summary from the committed score file (mainnet: data/calls/; devnet rehearsals: data/rehearsal/devnet-<block>/). */
function scoreOf(cluster: Cluster, blockId: string): string | null {
  const f = join(process.cwd(), cluster === "mainnet" ? `data/calls/${blockId}.score.json` : `data/rehearsal/devnet-${blockId}/score.json`);
  if (!existsSync(f)) return null;
  const sc = JSON.parse(readFileSync(f, "utf8"));
  if (!sc.items) return sc.status ?? null;
  const called = sc.items.filter((i: any) => !i.nc && i.hit !== null);
  const hits = called.filter((i: any) => i.hit).length;
  const nc = sc.items.filter((i: any) => i.nc).length;
  return `${called.length ? `${hits} hit / ${called.length - hits} miss` : "no call scored"}${nc ? ` · ${nc} NO CALL` : ""}${sc.rehearsal ? " (rehearsal, not counted)" : ""}`;
}
/** A reader's score line from data/calls/<block>.outside.json (scripts/score_outside.ts): only the first valid seal per wallet carries one. */
function outsideScoreOf(cluster: Cluster, blockId: string, signature: string): string | null {
  const f = join(process.cwd(), cluster === "mainnet" ? `data/calls/${blockId}.outside.json` : `data/rehearsal/devnet-${blockId}/outside.json`);
  if (!existsSync(f)) return null;
  const r = JSON.parse(readFileSync(f, "utf8")).rows?.find((x: any) => x.signature === signature);
  if (!r) return null;
  if (r.standing === "duplicate") return "duplicate: only the wallet's first seal counts";
  if (r.standing !== "counted") return "listed, not scored (late or invalid)";
  return `${r.hits} right of ${r.scored}${r.cohort === "later-information" ? " · later-information cohort" : ""}`;
}
const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z");

/** Every desk memo on mainnet and devnet, newest first. A call's timing is computed against its own weekend's anchor and bell. */
export async function ledger(): Promise<{ rows: LedgerEntry[]; errors: string[] }> {
  const rows: LedgerEntry[] = [], errors: string[] = [];
  for (const cluster of ["mainnet", "devnet"] as Cluster[]) {
    try {
      const memos = await deskMemos(cluster);
      // Signer lookups are bounded: desk-style memos (call/rule/record/other) always, reader memos only for the newest MAX_READER_LOOKUPS. Anyone can
      // post memos to the desk address, so an unbounded per-memo getTransaction would be a way to make this page fail. Rows past the bound show "—".
      const MAX_READER_LOOKUPS = 25;
      let readers = 0;
      const want = memos.map((m) => m.parsed.kind !== "outside" || readers++ < MAX_READER_LOOKUPS);
      const signers: (string | null)[] = [];
      for (let i = 0; i < memos.length; i += 8) {
        signers.push(...(await Promise.all(memos.slice(i, i + 8).map((m, j) => want[i + j] ? getTx(m.signature, cluster).then(txSigner).catch(() => null) : Promise.resolve(null)))));
      }
      for (const [k, m] of memos.entries()) {
        let timing: string | null = null;
        if (m.parsed.kind === "outside") {
          timing = "a reader's up/down/flat call, signed by their own key";
        } else if ("blockId" in m.parsed && /-REHEARSAL$/.test(m.parsed.blockId)) {
          timing = "seal-path rehearsal, dummy numbers";
        } else if (m.parsed.kind === "call") {
          try {
            const w = weekendFor(sundayOfBlock(m.parsed.blockId));
            const lag = Math.round((m.blockTime - w.A) / 60);
            timing = m.blockTime >= w.open ? `late: after the bell (+${lag} min)` : m.blockTime > w.A + 3600 ? `before the bell, later-information cohort (+${lag} min)` : `before the bell, main cohort (+${lag} min)`;
          } catch { timing = "unknown block"; }
        }
        rows.push({
          cluster, signature: m.signature, explorer: explorerTx(m.signature, cluster), slot: m.slot, blockTimeUtc: iso(m.blockTime),
          kind: m.parsed.kind, blockId: "blockId" in m.parsed ? m.parsed.blockId : null, memo: m.memo, timing,
          signer: signers[k], signerIsDesk: signers[k] === DESK[cluster],
          score: m.parsed.kind === "call" ? scoreOf(cluster, m.parsed.blockId) : m.parsed.kind === "outside" ? outsideScoreOf(cluster, m.parsed.blockId, m.signature) : null,
        });
      }
    } catch (e: any) { errors.push(`${cluster}: ${e.message}`); }
  }
  rows.sort((a, b) => b.blockTimeUtc.localeCompare(a.blockTimeUtc));
  return { rows, errors };
}
