// "Seal mine" step 1: everything the browser needs to build the reader's transaction — the coming block, its anchor and bell, the desk address,
// the tag, a fresh blockhash read through the server's RPC (the keyed endpoint never leaves the server). Nothing here signs or sends.
import { DESK, rpc, type Cluster } from "../../../../web/chain";
import { blockTimes, upcomingBlock } from "../../../../web/data";
import { loadRule } from "../../../../lib/ruleConstants.ts";

export const dynamic = "force-dynamic";
const PUBLIC_RPC = { mainnet: "https://api.mainnet-beta.solana.com", devnet: "https://api.devnet.solana.com" } as const;

export async function GET(req: Request) {
  const cluster: Cluster = new URL(req.url).searchParams.get("cluster") === "devnet" ? "devnet" : "mainnet";
  const c = loadRule().constants;
  const block = upcomingBlock();
  const t = blockTimes(block);
  const closed = Date.now() >= Date.parse(t.open);
  const body = {
    cluster, blockId: block, anchorUtc: t.A, openUtc: t.open, outcomeUtc: t.O, desk: DESK[cluster],
    tagLamports: c.tag.fallbackLamports, memoPrefix: c.memo.outsidePrefix, laterInformationMin: c.laterInformationMin,
    publicRpc: PUBLIC_RPC[cluster], closed,
  };
  if (closed) return Response.json({ ...body, error: `The window for ${block} closed at the bell (${t.open}). The next one opens after this weekend is scored.` }, { status: 409, headers: { "cache-control": "no-store" } });
  try {
    const { value } = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>(cluster, "getLatestBlockhash", [{ commitment: "confirmed" }], 0);
    return Response.json({ ...body, blockhash: value.blockhash, lastValidBlockHeight: value.lastValidBlockHeight }, { headers: { "cache-control": "no-store" } });
  } catch (e: any) {
    return Response.json({ ...body, error: `Could not read a blockhash from Solana ${cluster}: ${e.message}` }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
