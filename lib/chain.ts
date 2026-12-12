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
/** The desk address per cluster: localnet rehearsals sign with the devnet desk key. */
export const deskAddrFor = (cluster: Cluster, desk: Desk = loadDesk()) => (cluster === "mainnet" ? desk.mainnet : desk.devnet);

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

export interface Signed { signature: string; blockhash: string; lastValidBlockHeight: number; memo: string; signer: string; cluster: Cluster; signedAtUtc: string }

/**
 * One shot: fresh blockhash → sign → onSigned (the caller persists the signature BEFORE anything is broadcast) → send → confirm →
 * getTransaction. Throws on any error; nothing is retried blindly. A throw after onSigned leaves a pending record that resolvePending() settles.
 */
export async function sendMemo(conn: Connection, kp: Keypair, text: string, cluster: Cluster, onSigned?: (s: Signed) => void, afterSend?: () => void): Promise<SentMemo> {
  const bytes = Buffer.byteLength(text, "utf8");
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: kp.publicKey, blockhash, lastValidBlockHeight }).add(memoIx(kp.publicKey, text));
  tx.sign(kp);
  const signature = bs58.encode(tx.signature!);
  onSigned?.({ signature, blockhash, lastValidBlockHeight, memo: text, signer: kp.publicKey.toBase58(), cluster, signedAtUtc: new Date().toISOString() });
  const sent = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false, preflightCommitment: "confirmed" });
  if (sent !== signature) throw new Error(`RPC returned signature ${sent}, expected ${signature}`);
  afterSend?.(); // rehearsal-only crash point (scripts/seal.ts); never set on mainnet
  const conf = await conn.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  if (conf.value.err) throw new Error(`transaction ${signature} failed: ${JSON.stringify(conf.value.err)}`);
  return fetchSent(conn, signature, text, bytes, kp.publicKey.toBase58(), cluster);
}

async function fetchSent(conn: Connection, signature: string, text: string, bytes: number, signer: string, cluster: Cluster): Promise<SentMemo> {
  let got: any = null;
  for (let i = 0; i < 20 && !got; i++) {
    got = await conn.getTransaction(signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
    if (!got) await new Promise((r) => setTimeout(r, 500));
  }
  if (!got) throw new Error(`transaction ${signature} confirmed but getTransaction returned nothing`);
  return { signature, slot: got.slot, blockTime: got.blockTime ?? null, signer, memo: text, bytes, cluster, explorer: explorer(signature, cluster), tx: got };
}

/**
 * Settle a pending (signed, maybe broadcast) memo: "landed" (returns the SentMemo), "failed" (landed with an error), "expired" (not found in two
 * reads ≥ 30 s apart and the finalized block height is > 150 past its lastValidBlockHeight: it can never land, safe to sign again), or
 * "unknown" (anything else: wait, never re-sign).
 */
export async function resolvePending(conn: Connection, p: Signed, opts: { recheckMs?: number; heightMargin?: number } = {}): Promise<{ state: "landed" | "failed" | "expired" | "unknown"; sent?: SentMemo; err?: unknown }> {
  const { recheckMs = 30_000, heightMargin = 150 } = opts;
  const read = async () => {
    const st = (await conn.getSignatureStatuses([p.signature], { searchTransactionHistory: true })).value[0];
    if (st && st.err) return { state: "failed" as const, err: st.err };
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
      return { state: "landed" as const, sent: await fetchSent(conn, p.signature, p.memo, Buffer.byteLength(p.memo, "utf8"), p.signer, p.cluster) };
    }
    return st ? { state: "unknown" as const } : null; // seen but not yet confirmed → unknown; not seen → maybe expired
  };
  const first = await read();
  if (first) return first;
  if ((await conn.getBlockHeight("finalized")) <= p.lastValidBlockHeight + heightMargin) return { state: "unknown" };
  // "expired" voids a signature, so it needs a second null read after a pause: a lagging RPC must not turn a landed seal into a second one.
  await new Promise((r) => setTimeout(r, recheckMs));
  const second = await read();
  if (second) return second;
  return { state: (await conn.getBlockHeight("finalized")) > p.lastValidBlockHeight + heightMargin ? "expired" : "unknown" };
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

export interface LedgerRow { signature: string; slot: number; blockTime: number | null; err: unknown; memo: string | null; parsed: ParsedMemo | null; signer: string | null }

/**
 * Every signature touching the desk (paged, 1,000 per page), with its memo parsed. Failed transactions are kept and flagged, never scored.
 * For every wd1 memo the fee payer (signer) is read with getTransaction: anyone can send a "wd1|…" memo plus a tag transfer to the desk,
 * so a call counts as the desk's only when the desk signed it.
 */
export async function readLedger(conn: Connection, desk: PublicKey, maxPages = 20): Promise<LedgerRow[]> {
  const rows: LedgerRow[] = [];
  let before: string | undefined;
  for (let p = 0; p < maxPages; p++) {
    const page: ConfirmedSignatureInfo[] = await conn.getSignaturesForAddress(desk, { before, limit: 1000 }, "confirmed");
    for (const s of page) {
      const texts = memoTexts(s.memo);
      const wd = texts.find((t) => t.startsWith("wd1")) ?? null;
      let signer: string | null = null;
      if (wd) {
        const tx: any = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
        const k0 = tx?.transaction?.message?.staticAccountKeys?.[0] ?? tx?.transaction?.message?.accountKeys?.[0];
        signer = k0 ? (typeof k0 === "string" ? k0 : k0.toBase58()) : null;
      }
      rows.push({ signature: s.signature, slot: s.slot, blockTime: s.blockTime ?? null, err: s.err, memo: wd ?? s.memo ?? null, parsed: wd ? parseMemo(wd) : null, signer });
    }
    if (page.length < 1000) break;
    before = page.at(-1)!.signature;
  }
  return rows;
}

