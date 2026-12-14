// The frozen rule's call for a past weekend, labelled as a replay (never "sealed"). ?ticker=SPYx or all.
import { replayById, web } from "../../../../web/data";
export async function GET(req: Request, { params }: { params: Promise<{ block: string }> }) {
  const { block } = await params;
  const w = replayById(block);
  if (!w) return Response.json({ error: `not an evaluated weekend; evaluated: ${web.weekends[0].id} … ${web.weekends.at(-1)!.id}` }, { status: 404 });
  const t = new URL(req.url).searchParams.get("ticker") ?? "all";
  if (t !== "all" && !web.tickers.includes(t)) return Response.json({ error: `ticker one of ${web.tickers.join(", ")} or all` }, { status: 400 });
  const pick = (x: any) => { const { trace, stale, ...rest } = x; return { ...rest, traceBpsFromF: trace, staleHours: stale }; };
  const items = t === "all" ? Object.fromEntries(Object.entries(w.items).map(([k, v]) => [k, pick(v)])) : Object.hasOwn(w.items, t) ? Object.fromEntries([[t, pick(w.items[t])]]) : null;
  if (!items) return Response.json({ error: `ticker one of ${web.tickers.join(", ")} or all` }, { status: 400 });
  return Response.json({
    label: "REPLAYED BY THE FROZEN RULE — NOT SEALED AT THE TIME", ruleSha256: web.ruleHash, backtestSha256: web.backtestSha256,
    block: w.id, F: w.F, A: w.A, open: w.open, O: w.O, fit: w.fit, items, attribution: "Data by CoinGecko API",
  }, { headers: { "cache-control": "public, s-maxage=3600" } });
}
