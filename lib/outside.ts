// Outside seals ("Seal mine"), server/script half: scoring. The memo builder, transaction builder and hit rule are in lib/outsideMemo.ts (client-safe).
// Scoring is RULE.md §5: up/down is right when sign(S) matches; flat is right when |S| < floor_k; the same one information cutoff as the desk's.
import { parseMemo } from "./canonical.ts";
import { checkSeal, standings, type Cohort, type SealRow, type Standing } from "./score.ts";
import type { Weekend } from "./calendar.ts";
import { scorePick, type Dir } from "./outsideMemo.ts";
export * from "./outsideMemo.ts";

export interface OutsideRow extends SealRow { memo: string | null }
export interface OutsideScored {
  signature: string; signer: string | null; blockTime: number | null; sealLagMin: number; cohort: Cohort; standing: Standing;
  picks: { ticker: string; dir: Dir; S: number | null; floorBps: number | null; hit: boolean | null }[];
  hits: number; scored: number;
}
export interface OutsideSummary { block: string; wallets: number; countedSeals: number; cohorts: Record<Cohort, { wallets: number; picks: number; hits: number }>; rows: OutsideScored[] }

/**
 * Score every outside seal of one weekend. `rows` are ledger rows already read from the chain (desk address); `outcomes` maps ticker → S (bps)
 * and `floors` ticker → floor_k, both taken from the desk's own score of that weekend. A reader's first valid seal per wallet per weekend counts,
 * later ones are duplicates (never scored); late (blockTime ≥ open) and malformed seals are listed, never scored; a seal after A + laterInformationMin
 * is in the labelled later-information cohort. The desk's wallet is never counted as a reader.
 */
export function scoreOutsideSeals(block: string, rows: OutsideRow[], desk: string, w: Weekend, laterInformationMin: number, outcomes: Map<string, number | null>, floors: Map<string, number | null>): OutsideSummary {
  const parsed = rows.map((r) => ({ r, p: r.memo ? parseMemo(r.memo) : null }));
  const asRows: SealRow[] = parsed.map(({ r, p }) => ({
    signature: r.signature, signer: r.signer, slot: r.slot, blockTime: r.blockTime, failed: r.failed,
    kind: p?.kind ?? "none", blockId: p && p.kind === "outside" ? p.blockId : null,
    accepted: !!p && p.kind === "outside" && p.blockId === block && !!r.blockTime && r.signer != null && r.signer !== desk && checkSeal(p, r.blockTime, w, laterInformationMin).accepted,
  }));
  const st = standings(asRows, desk);
  const out: OutsideScored[] = [];
  for (const { r, p } of parsed) {
    if (!p || p.kind !== "outside" || p.blockId !== block || !r.blockTime) continue;
    const chk = checkSeal(p, r.blockTime, w, laterInformationMin);
    const standing: Standing = r.signer === desk ? "not-counted" : st.get(r.signature) ?? "not-counted";
    const picks = p.items.map((it) => {
      const S = outcomes.get(it.ticker) ?? null, floorBps = floors.get(it.ticker) ?? null;
      return { ticker: it.ticker, dir: it.dir, S, floorBps, hit: standing === "counted" ? scorePick(it.dir, S, floorBps) : null };
    });
    const sc = picks.filter((x) => x.hit !== null);
    out.push({ signature: r.signature, signer: r.signer, blockTime: r.blockTime, sealLagMin: chk.sealLagMin, cohort: chk.cohort, standing, picks, hits: sc.filter((x) => x.hit).length, scored: sc.length });
  }
  const cohorts: OutsideSummary["cohorts"] = { main: { wallets: 0, picks: 0, hits: 0 }, "later-information": { wallets: 0, picks: 0, hits: 0 } };
  for (const o of out.filter((x) => x.standing === "counted")) { const c = cohorts[o.cohort]; c.wallets++; c.picks += o.scored; c.hits += o.hits; }
  return { block, wallets: new Set(out.filter((x) => x.standing === "counted").map((x) => x.signer)).size, countedSeals: out.filter((x) => x.standing === "counted").length, cohorts, rows: out };
}
