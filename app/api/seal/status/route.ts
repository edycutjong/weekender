// "Seal mine" step 3: has the reader's transaction landed? Read-only; one signature at a time.
import { rpc, explorerTx, type Cluster } from "../../../../web/chain";

export const dynamic = "force-dynamic";
const B58 = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const cluster: Cluster = q.get("cluster") === "devnet" ? "devnet" : "mainnet";
  const sig = q.get("sig") ?? "";
  if (!B58.test(sig)) return Response.json({ error: "not a signature" }, { status: 400 });
  try {
    const r = await rpc<{ value: ({ confirmationStatus: string; err: unknown; slot: number } | null)[] }>(cluster, "getSignatureStatuses", [[sig], { searchTransactionHistory: true }], 0);
    const s = r.value[0];
    return Response.json({ signature: sig, cluster, explorer: explorerTx(sig, cluster), found: !!s, status: s?.confirmationStatus ?? null, failed: s ? s.err !== null : null, slot: s?.slot ?? null }, { headers: { "cache-control": "no-store" } });
  } catch (e: any) { return Response.json({ error: e.message }, { status: 502 }); }
}
