// GET /api/verify?sig=&cluster= → the raw getTransaction JSON, read with the server's RPC (a keyed endpoint for mainnet).
// The browser does every check itself (memo bytes, sha256, call field, timing). If the RPC is unreachable, the copy recorded at seal time
// (data/chain/<cluster>-<sig>.json) is served and labelled "recorded".
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getTx, rpcFor, type Cluster } from "../../../web/chain";
import { Brake, clientKey } from "../../../lib/brake.ts";

const brake = new Brake(30, 60_000, 300); // a page load verifies a handful of transactions; recorded copies below are not rate-limited

export const dynamic = "force-dynamic";
const SIG = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const sig = u.searchParams.get("sig") ?? "";
  const cluster = (u.searchParams.get("cluster") ?? "mainnet") as Cluster;
  if (!SIG.test(sig) || !["mainnet", "devnet"].includes(cluster)) return Response.json({ error: "bad sig or cluster" }, { status: 400 });
  const rec = join(process.cwd(), "data/chain", `${cluster}-${sig}.json`);
  if (!existsSync(rec) && !brake.take(clientKey(req))) return Response.json({ error: "Too many verifications this minute; wait a minute." }, { status: 429 });
  try {
    const tx = await getTx(sig, cluster);
    if (tx) return Response.json({ tx, source: `${cluster} RPC (${rpcFor(cluster).keyed ? "the server's keyed endpoint" : "public endpoint"})` }, { headers: { "cache-control": "public, s-maxage=300" } });
  } catch { /* fall back to the recorded copy */ }
  if (existsSync(rec)) return Response.json({ tx: JSON.parse(readFileSync(rec, "utf8")), source: "the copy recorded at seal time (RPC unreachable) — check the explorer link too" });
  return Response.json({ error: "transaction not found" }, { status: 404 });
}
