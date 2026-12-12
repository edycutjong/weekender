// One call by block id: the committed mainnet call JSON (byte-exact pre-image of the memo's sha256), its seal and score files.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{4}-W\d{2}$/.test(id)) return Response.json({ error: "block id like 2026-W50" }, { status: 400 });
  const f = (s: string) => join(process.cwd(), "data/calls", `${id}.${s}`);
  if (!existsSync(f("call.json"))) return Response.json({ error: `no committed call for ${id} (the chain may still hold its memo: /api/call/latest)` }, { status: 404 });
  const read = (s: string) => (existsSync(f(s)) ? JSON.parse(readFileSync(f(s), "utf8")) : null);
  return Response.json({ blockId: id, call: read("call.json"), callBytes: `/raw/calls/mainnet-${id}.call.json`, seal: read("seal.json"), score: read("score.json"), attribution: "Data by CoinGecko API" });
}
