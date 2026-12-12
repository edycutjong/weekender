// X1 `/me`: read a wallet's xStock balances from CoinGecko (server-side, key never leaves) and price the desk's call band on them.
// The address arrives in a POST body (never a URL); nothing is stored. The call is the sealed one when it exists, else the latest replayed weekend, labelled.
import { CG_BASE, loadKey } from "../../../lib/cg.ts";
import { exposure, SOLANA_ADDR, type BalanceRow, type CallBand } from "../../../lib/exposure.ts";
import { frontReplay, liveCall, upcomingBlock } from "../../../web/data";
import example from "../../../data/web/example-wallet.json";

export const dynamic = "force-dynamic";
const hits: number[] = [];
const WINDOW_MS = 60_000, MAX_PER_MIN = 30; // a per-instance brake on the shared key; the real limit is CoinGecko's 500 rpm

export async function POST(req: Request) {
  const now = Date.now();
  while (hits.length && now - hits[0] > WINDOW_MS) hits.shift();
  if (hits.length >= MAX_PER_MIN) return Response.json({ error: "Too many lookups this minute; try again in a minute." }, { status: 429 });
  hits.push(now);
  let address = "";
  try { address = String((await req.json()).address ?? "").trim(); } catch { /* falls through to the 400 */ }
  if (!SOLANA_ADDR.test(address)) return Response.json({ error: "That is not a Solana address (32–44 base58 characters)." }, { status: 400 });

  // the call to price: the sealed one for the coming weekend if the chain has it, else the latest weekend the rule called, replayed
  const block = upcomingBlock();
  const { call } = await liveCall(block).catch(() => ({ call: null }));
  let bands: CallBand[], source: { kind: "sealed" | "replay"; blockId: string; note: string };
  if (call) {
    bands = call.items.map((i) => ({ ticker: i.ticker, nc: i.nc, shat: i.shat, lo: i.lo, hi: i.hi }));
    source = { kind: "sealed", blockId: call.blockId, note: `the desk's call for ${call.blockId}, sealed on ${call.cluster}` };
  } else {
    const { weekend } = frontReplay();
    bands = Object.entries(weekend.items).map(([ticker, i]) => ({ ticker, nc: i.status !== "call", shat: i.shat, lo: i.lo, hi: i.hi }));
    source = { kind: "replay", blockId: weekend.id, note: `${weekend.id} replayed by the frozen rule; the ${block} call is not sealed yet (it lands Sunday 22:15–23:00 UTC)` };
  }

  let rows: BalanceRow[], origin: { kind: "live" | "recorded"; note: string };
  try {
    const r = await fetch(`${CG_BASE}/onchain/wallets/${address}/balances?networks=solana`, { headers: { "x-cg-pro-api-key": loadKey(), accept: "application/json" }, cache: "no-store" });
    if (r.status === 404) { rows = []; origin = { kind: "live", note: "CoinGecko /onchain/wallets/{address}/balances returned no balances for this address" }; }
    else if (!r.ok) throw new Error(`CoinGecko HTTP ${r.status}`);
    else { rows = (await r.json())?.data?.attributes?.balances ?? []; origin = { kind: "live", note: "CoinGecko /onchain/wallets/{address}/balances?networks=solana, read just now" }; }
  } catch (e: any) {
    if (address !== example.wallet_address) return Response.json({ error: `The balance lookup failed (${e.message}). Nothing was guessed.` }, { status: 502 });
    rows = example.balances as BalanceRow[];
    origin = { kind: "recorded", note: `CoinGecko is unavailable right now (${e.message}); showing the response recorded on ${example.recordedAtUtc} for this public example address` };
  }
  return Response.json({ address, source, origin, exposure: exposure(rows, bands) }, { headers: { "cache-control": "no-store" } });
}
