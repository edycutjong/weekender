// The front page's query as JSON: the coming weekend's timing and its sealed call (read from the chain; joined with the committed JSON/score).
import { blockTimes, liveCall, RULE_SHA, upcomingBlock } from "../../../../web/data";
export const revalidate = 30;
export async function GET() {
  const blockId = upcomingBlock();
  const { call, error, rpc } = await liveCall(blockId);
  return Response.json({
    blockId, times: blockTimes(blockId), ruleSha256: RULE_SHA, status: call ? (call.score ? "scored" : "sealed") : "not sealed",
    call, chainError: error, rpc: rpc.keyed ? "keyed" : "public", attribution: "Data by CoinGecko API",
  }, { headers: { "cache-control": "public, s-maxage=30" } });
}
