// The client-safe half of outside seals: the memo a reader signs, the unsigned transaction that carries it, and the hit rule. No node: imports,
// so the browser bundle can use it. The scorer (needs canonical.ts, which hashes with node:crypto) lives in lib/outside.ts.
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";

export type Dir = "up" | "down" | "flat";
export const DIRS: Dir[] = ["up", "flat", "down"];
export const OUTSIDE_TICKERS = ["SPYx", "QQQx", "NVDAx", "TSLAx", "AAPLx", "CRCLx"] as const;
export const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export interface Pick { ticker: string; dir: Dir }

/** The exact memo text a reader signs. One pick per ticker, in the desk's ticker order; at least one pick; round-trips through parseMemo. */
export function outsideMemo(blockId: string, picks: Pick[], prefix = "wd1u"): string {
  if (!/^\d{4}-W\d{2}$/.test(blockId)) throw new Error(`bad block id ${blockId}`);
  const seen = new Set<string>();
  for (const p of picks) {
    if (!(OUTSIDE_TICKERS as readonly string[]).includes(p.ticker)) throw new Error(`unknown ticker ${p.ticker}`);
    if (!DIRS.includes(p.dir)) throw new Error(`bad direction ${p.dir}`);
    if (seen.has(p.ticker)) throw new Error(`duplicate ticker ${p.ticker}`);
    seen.add(p.ticker);
  }
  if (!picks.length) throw new Error("pick at least one ticker");
  const ordered = OUTSIDE_TICKERS.flatMap((t) => picks.filter((p) => p.ticker === t));
  const text = `${prefix}|${blockId}|${ordered.map((p) => `${p.ticker}:${p.dir}`).join(",")}`;
  if (!/^wd1u\|\d{4}-W\d{2}\|([A-Za-z]+:(up|down|flat),?)+$/.test(text.replace(/,$/, "")) || text.endsWith(",")) throw new Error("memo is not a wd1u memo");
  return text;
}

/** The unsigned transaction: the tag transfer to the desk (so the desk's address lists it) + the Memo instruction signed by the reader. */
export function sealTransaction(payer: PublicKey, desk: PublicKey, memo: string, tagLamports: number, blockhash: string, lastValidBlockHeight: number): Transaction {
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight });
  tx.add(SystemProgram.transfer({ fromPubkey: payer, toPubkey: desk, lamports: tagLamports }));
  tx.add(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: payer, isSigner: true, isWritable: false }], data: Buffer.from(memo, "utf8") }));
  return tx;
}

/** hit/miss for one reader pick. S null (no outcome) → null; flat uses the ticker's own floor from the sealed call. */
export function scorePick(dir: Dir, S: number | null, floorBps: number | null): boolean | null {
  if (S === null) return null;
  if (dir === "flat") return floorBps === null ? null : Math.abs(S) < floorBps;
  return dir === "up" ? S > 0 : S < 0;
}

