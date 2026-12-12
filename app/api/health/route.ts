// source live|recorded, rule hash, last desk seal, and CoinGecko /key credits (when the server has a key; the key never leaves the server).
import { bt, RULE_SHA, web } from "../../../web/data";
import { deskMemos, rpcFor } from "../../../web/chain";
export const revalidate = 60;
export async function GET() {
  const key = process.env.COINGECKO_API_KEY;
  let cg: unknown = { status: "no key on this server: pages read the committed fixture (recorded data)" };
  if (key) {
    try {
      const r = await fetch("https://pro-api.coingecko.com/api/v3/key", { headers: { "x-cg-pro-api-key": key }, next: { revalidate: 300 } });
      const j = await r.json();
      cg = r.ok ? { status: "ok", endpoint: "GET /key", plan: j.plan, rateLimitPerMinute: j.rate_limit_request_per_minute, monthlyCallCredit: j.monthly_call_credit, currentTotalMonthlyCalls: j.current_total_monthly_calls, currentRemainingMonthlyCalls: j.current_remaining_monthly_calls } : { status: `GET /key HTTP ${r.status}` };
    } catch (e: any) { cg = { status: `GET /key failed: ${e.message}` }; }
  }
  let lastSeal: unknown = null, chain = "ok";
  try { const m = (await deskMemos("mainnet")).find((x) => x.parsed.kind === "call"); lastSeal = m ? { signature: m.signature, memo: m.memo, blockTime: m.blockTime } : null; } catch (e: any) { chain = e.message; }
  return Response.json({
    source: "recorded", note: "pages read the committed fixture + the chain; the live seal reads CoinGecko from the desk's machine at the anchor",
    ruleSha256: RULE_SHA, backtestSha256: web.backtestSha256, fixture: bt.fixture, lastDeskSealMainnet: lastSeal, chain,
    rpc: rpcFor("mainnet").keyed ? "keyed (server env)" : "public mainnet-beta", coingecko: cg, attribution: "Data by CoinGecko API",
  });
}
