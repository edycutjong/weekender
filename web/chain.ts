import "server-only";
// Server-side Solana reads (JSON-RPC over fetch). Bounded by page-level revalidation (/, /ledger and /api/ledger regenerate at most every 30 s); a POST fetch is not relied on for caching. The RPC URL is a server env var (a keyed endpoint in production);
// without it the public endpoint is used and the page says so. Nothing here signs anything.
import desk from "../desk.json";
import { memoTexts, parseMemo, type ParsedMemo } from "../lib/canonical.ts";

export type Cluster = "mainnet" | "devnet";
export const DESK = desk as { mainnet: string; devnet: string };

export function rpcFor(cluster: Cluster): { url: string; keyed: boolean } {
  const env = process.env.SOLANA_RPC_URL;
  if (cluster === "devnet") return { url: "https://api.devnet.solana.com", keyed: false };
  return env && !/devnet|127\.0\.0\.1|localhost/.test(env) ? { url: env, keyed: true } : { url: "https://api.mainnet-beta.solana.com", keyed: false };
}
export const explorerTx = (sig: string, cluster: Cluster) => `https://explorer.solana.com/tx/${sig}${cluster === "devnet" ? "?cluster=devnet" : ""}`;
export const explorerAddr = (a: string, cluster: Cluster) => `https://explorer.solana.com/address/${a}${cluster === "devnet" ? "?cluster=devnet" : ""}`;

export async function rpc<T>(cluster: Cluster, method: string, params: unknown[], revalidate = 30): Promise<T> {
  const { url } = rpcFor(cluster);
  const r = await fetch(url, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    next: { revalidate },
  });
  if (!r.ok) throw new Error(`${method}: HTTP ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(`${method}: ${j.error.message ?? JSON.stringify(j.error)}`);
  return j.result as T;
}

export interface SigInfo { signature: string; slot: number; blockTime: number | null; err: unknown; memo: string | null }
export interface DeskMemo { signature: string; slot: number; blockTime: number; memo: string; parsed: ParsedMemo }

/** Every successful memo on the desk address (newest first), parsed. One page of 1,000 is far more than the desk will ever write. */
export async function deskMemos(cluster: Cluster): Promise<DeskMemo[]> {
  const sigs = await rpc<SigInfo[]>(cluster, "getSignaturesForAddress", [DESK[cluster], { limit: 1000 }]);
  const out: DeskMemo[] = [];
  for (const s of sigs) {
    if (s.err !== null || s.blockTime === null) continue;
    for (const m of memoTexts(s.memo)) out.push({ signature: s.signature, slot: s.slot, blockTime: s.blockTime, memo: m, parsed: parseMemo(m) });
  }
  return out;
}

/** The raw getTransaction JSON (the same encoding scripts/seal.ts records into data/chain/). */
export async function getTx(sig: string, cluster: Cluster, revalidate = 300): Promise<any | null> {
  return rpc<any | null>(cluster, "getTransaction", [sig, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "finalized" }], revalidate);
}

/** Signer = the first account key (fee payer, the only signer of a desk memo). */
export const txSigner = (tx: any): string | null => tx?.transaction?.message?.accountKeys?.[0] ?? null;
