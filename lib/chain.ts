// Solana side of the seal path: clusters, key guards, the one-shot memo send, the data/chain/ recorder and the ledger reader.
// Keys are read from paths outside the repo only. Mainnet signing needs an explicit keypair path AND --confirm-mainnet AND the key must be
// the registered desk (desk.json); there is no default mainnet key and no auto-signing path.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, type ConfirmedSignatureInfo } from "@solana/web3.js";
import bs58 from "bs58";
import { memoTexts, parseMemo, type ParsedMemo } from "./canonical.ts";

export type Cluster = "mainnet" | "devnet" | "localnet";
export const MEMO_V2 = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const KEYDIR = join(homedir(), ".config", "weekender");
export const LOCALNET_RPC = process.env.LOCALNET_RPC_URL ?? "http://127.0.0.1:18104";

export interface Desk { mainnet: string; devnet: string; localnet?: string }
export const loadDesk = (path = "desk.json"): Desk => JSON.parse(readFileSync(path, "utf8"));

export function rpcUrl(cluster: Cluster): string {
  const env = process.env.SOLANA_RPC_URL;
  if (cluster === "localnet") return LOCALNET_RPC;
  if (cluster === "devnet") return env && /devnet/.test(env) ? env : "https://api.devnet.solana.com";
  return env && !/devnet|127\.0\.0\.1|localhost/.test(env) ? env : "https://api.mainnet-beta.solana.com";
}
export const explorer = (sig: string, cluster: Cluster) =>
  cluster === "mainnet" ? `https://explorer.solana.com/tx/${sig}` : cluster === "devnet" ? `https://explorer.solana.com/tx/${sig}?cluster=devnet`
    : `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(LOCALNET_RPC)}`;

export const readKeypair = (path: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));

/**
 * Resolve the signing key for a cluster. devnet/localnet: the agent-generated desk-devnet key in ~/.config/weekender/ (devnet only).
 * mainnet: only a path the HUMAN passes, only with confirmMainnet, and only if its public key is the registered mainnet desk.
 */
export function signerFor(cluster: Cluster, opts: { keypairPath?: string; confirmMainnet?: boolean; desk: Desk }): Keypair {
  if (cluster === "mainnet") {
    if (!opts.confirmMainnet) throw new Error("mainnet: refusing without --confirm-mainnet");
    if (!opts.keypairPath) throw new Error("mainnet: refusing without --keypair <path> (the human passes the desk key path; there is no default)");
    const kp = readKeypair(opts.keypairPath);
    if (kp.publicKey.toBase58() !== opts.desk.mainnet) throw new Error(`mainnet: refusing key ${kp.publicKey.toBase58()}: not the registered desk ${opts.desk.mainnet}`);
    return kp;
  }
  const path = opts.keypairPath ?? join(KEYDIR, "desk-devnet.json");
  const kp = readKeypair(path);
  if (cluster === "devnet" && kp.publicKey.toBase58() !== opts.desk.devnet) throw new Error(`devnet: refusing key ${kp.publicKey.toBase58()}: not the registered devnet desk ${opts.desk.devnet}`);
  if (opts.desk.mainnet && kp.publicKey.toBase58() === opts.desk.mainnet) throw new Error("the mainnet desk key is never used off mainnet");
  return kp;
}

export const memoIx = (signer: PublicKey, text: string) =>
  new TransactionInstruction({ programId: MEMO_V2, keys: [{ pubkey: signer, isSigner: true, isWritable: false }], data: Buffer.from(text, "utf8") });

export interface SentMemo { signature: string; slot: number; blockTime: number | null; signer: string; memo: string; bytes: number; cluster: Cluster; explorer: string; tx: unknown }

/** One shot: fresh blockhash → sign → send → confirm → getTransaction (recorded). Throws on any error; nothing is retried blindly. */
export async function sendMemo(conn: Connection, kp: Keypair, text: string, cluster: Cluster): Promise<SentMemo> {
  const bytes = Buffer.byteLength(text, "utf8");
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: kp.publicKey, blockhash, lastValidBlockHeight }).add(memoIx(kp.publicKey, text));
  tx.sign(kp);
  const signature = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false, preflightCommitment: "confirmed" });
  const conf = await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  if (conf.value.err) throw new Error(`transaction ${signature} failed: ${JSON.stringify(conf.value.err)}`);
  let got: any = null;
  for (let i = 0; i < 20 && !got; i++) {
    got = await conn.getTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    if (!got) await new Promise((r) => setTimeout(r, 500));
  }
  if (!got) throw new Error(`transaction ${signature} confirmed but getTransaction returned nothing`);
  return { signature, slot: got.slot, blockTime: got.blockTime ?? null, signer: kp.publicKey.toBase58(), memo: text, bytes, cluster, explorer: explorer(signature, cluster), tx: got };
}

/** data/chain/<cluster>-<sig>.json: the raw getTransaction JSON, the browser verifier's input (localnet rehearsals: data/rehearsal/chain/). */
export function recordTx(sig: string, cluster: Cluster, tx: unknown, dir = cluster === "localnet" ? "data/rehearsal/chain" : "data/chain"): string {
  mkdirSync(dir, { recursive: true });
  const f = `${dir}/${cluster}-${sig}.json`;
  writeFileSync(f, JSON.stringify(tx, null, 1) + "\n");
  return f;
}

/** The memo texts inside a recorded getTransaction JSON (Memo v2 instructions, any order). */
export function memosInTx(tx: any): string[] {
  const keys: string[] = (tx?.transaction?.message?.accountKeys ?? tx?.transaction?.message?.staticAccountKeys ?? []).map((k: any) => (typeof k === "string" ? k : k.toBase58?.() ?? String(k)));
  const ixs: any[] = tx?.transaction?.message?.instructions ?? tx?.transaction?.message?.compiledInstructions ?? [];
  const out: string[] = [];
  for (const ix of ixs) {
    if (keys[ix.programIdIndex] !== MEMO_V2.toBase58()) continue;
    const data = typeof ix.data === "string" ? Buffer.from(bs58.decode(ix.data)) : Buffer.from(ix.data);
    out.push(data.toString("utf8"));
  }
  return out;
}

export interface LedgerRow { signature: string; slot: number; blockTime: number | null; err: unknown; memo: string | null; parsed: ParsedMemo | null }

/** Every signature touching the desk (paged, 1,000 per page), with its memo parsed. Failed transactions are kept and flagged, never scored. */
export async function readLedger(conn: Connection, desk: PublicKey, maxPages = 20): Promise<LedgerRow[]> {
  const rows: LedgerRow[] = [];
  let before: string | undefined;
  for (let p = 0; p < maxPages; p++) {
    const page: ConfirmedSignatureInfo[] = await conn.getSignaturesForAddress(desk, { before, limit: 1000 }, "confirmed");
    for (const s of page) {
      const texts = memoTexts(s.memo);
      const wd = texts.find((t) => t.startsWith("wd1")) ?? null;
      rows.push({ signature: s.signature, slot: s.slot, blockTime: s.blockTime ?? null, err: s.err, memo: wd ?? s.memo ?? null, parsed: wd ? parseMemo(wd) : null });
    }
    if (page.length < 1000) break;
    before = page.at(-1)!.signature;
  }
  return rows;
}

