// K0b sponsor spike: distinct CoinGecko Pro endpoints in ONE script, each response recorded as a fixture
// (data/fixtures/spike/*.json), plus the K1 API-semantics checks that the stitcher depends on:
//  - ohlcv_list timestamp label (candle start or end), checked against the pool's own trades
//  - token=<mint> on a wrong-side pool returns the xStock's price
//  - page 11 of a token's pool list (>10 pages is Analyst-gated per the changelog)
//  - include_inactive_source=true vs without: does the pool list change?
//  - /coins/<xstock-id>/market_chart/range works for an xStock coin id
//  - /onchain/wallets/{addr}/balances row shape for an xStock holding
// Usage: tsx scripts/spike.ts   (writes data/fixtures/spike/ and docs/receipts/spike.json)
import { mkdirSync, writeFileSync } from "node:fs";
import { CoinGecko, CgError } from "../lib/cg.ts";
import { TICKERS } from "../lib/tickers.ts";
import { USDC } from "../lib/quotes.ts";

const FX = "data/fixtures/spike";
mkdirSync(FX, { recursive: true });
mkdirSync("docs/receipts", { recursive: true });
const cg = new CoinGecko({ rpm: 300 });
const NVDA = TICKERS.find((t) => t.ticker === "NVDAx")!;
const save = (name: string, body: unknown) => writeFileSync(`${FX}/${name}.json`, JSON.stringify(body, null, 1));
const endpoints = new Set<string>();
const hit = (tmpl: string) => endpoints.add(tmpl);
const out: Record<string, unknown> = { ranAt: new Date().toISOString() };

// 1. /key — plan and usage (the response is about our own key; no secret in it)
const key = await cg.get("/key");
hit("/key");
save("key", key);
out.key = { plan: key.plan, rateLimitPerMinute: key.rate_limit_request_per_minute, monthlyTotal: key.monthly_call_credit, usedThisMonth: key.current_total_monthly_calls };

// 2. /rwas/{id}?tokens=true — the issuer's tokens and the Solana mint
const rwa = await cg.get(`/rwas/${NVDA.rwaId}`, { tokens: true, tokenized_market_data: true });
hit("/rwas/{id}");
save("rwas-nvidia", rwa);
const xs = (rwa.tokens ?? []).find((t: any) => t.platforms?.solana === NVDA.mint);
out.rwas = { id: rwa.id, tokens: (rwa.tokens ?? []).length, xstockCoinId: xs?.id ?? null, solanaMintMatches: !!xs };

// 3. /onchain/networks/solana/tokens/{mint}/pools — with and without include_inactive_source, all pages, plus page 11
async function allPools(flag: boolean) {
  const ids: string[] = [];
  let pages = 0;
  for (let page = 1; page <= 10; page++) {
    const r = await cg.get(`/onchain/networks/solana/tokens/${NVDA.mint}/pools`, {
      page, include: "base_token,quote_token", sort: "h24_volume_usd_liquidity_desc", ...(flag ? { include_inactive_source: true } : {}),
    });
    pages++;
    if (page === 1) save(`pools-nvdax-p1${flag ? "-inactive" : ""}`, r);
    for (const d of r.data ?? []) ids.push(d.attributes.address);
    if ((r.data ?? []).length < 20) break;
  }
  return { ids, pages };
}
hit("/onchain/networks/{network}/tokens/{token}/pools");
const withFlag = await allPools(true);
const noFlag = await allPools(false);
const onlyWith = withFlag.ids.filter((x) => !noFlag.ids.includes(x));
const onlyWithout = noFlag.ids.filter((x) => !withFlag.ids.includes(x));
let page11: unknown;
try {
  const r = await cg.get(`/onchain/networks/solana/tokens/${NVDA.mint}/pools`, { page: 11, sort: "h24_volume_usd_liquidity_desc" });
  page11 = { status: 200, rows: (r.data ?? []).length };
  save("pools-nvdax-p11", r);
} catch (e) {
  page11 = e instanceof CgError ? { status: e.status, body: e.body } : { error: String(e) };
}
out.pools = { withFlag: { pools: withFlag.ids.length, pages: withFlag.pages }, withoutFlag: { pools: noFlag.ids.length, pages: noFlag.pages }, onlyWithFlag: onlyWith.length, onlyWithoutFlag: onlyWithout.length, page11 };

// pick the top USDC pool with NVDAx as base, and a wrong-side pool (NVDAx as quote)
const p1 = await cg.get(`/onchain/networks/solana/tokens/${NVDA.mint}/pools`, { page: 1, include: "base_token,quote_token", sort: "h24_volume_usd_liquidity_desc" });
const rel = (d: any, k: string) => d.relationships[k].data.id.replace(/^solana_/, "");
const usdcPool = p1.data.find((d: any) => rel(d, "base_token") === NVDA.mint && rel(d, "quote_token") === USDC);
const wrongSide = p1.data.find((d: any) => rel(d, "quote_token") === NVDA.mint);

// 4. /onchain/networks/solana/pools/{pool}/ohlcv/hour — the backtest's series
const now = Math.floor(Date.now() / 1000);
const ohlcv = await cg.get(`/onchain/networks/solana/pools/${usdcPool.attributes.address}/ohlcv/hour`, { aggregate: 1, limit: 48, currency: "usd", token: NVDA.mint });
hit("/onchain/networks/{network}/pools/{pool}/ohlcv/{timeframe}");
save("pool-ohlcv-nvdax-usdc", ohlcv);
const candles: number[][] = ohlcv.data.attributes.ohlcv_list;
const lastTs = Math.max(...candles.map((c) => c[0]));
out.poolOhlcv = { pool: usdcPool.attributes.address, name: usdcPool.attributes.name, candles: candles.length, lastLabel: new Date(lastTs * 1000).toISOString(), now: new Date(now * 1000).toISOString(), currentHourStart: new Date(Math.floor(now / 3600) * 3600 * 1000).toISOString(), order: candles[0][0] > candles[1][0] ? "newest-first" : "oldest-first" };

// 5. /onchain/networks/solana/pools/{pool}/trades — label check: is a candle's close the last trade in [L, L+1h) (start label) or in [L-1h, L) (end label)?
const trades = await cg.get(`/onchain/networks/solana/pools/${usdcPool.attributes.address}/trades`, {});
hit("/onchain/networks/{network}/pools/{pool}/trades");
save("pool-trades-nvdax-usdc", trades);
const tr = (trades.data ?? []).map((d: any) => {
  const a = d.attributes;
  const px = a.to_token_address === NVDA.mint ? Number(a.price_to_in_usd) : Number(a.price_from_in_usd);
  return { ts: Math.floor(Date.parse(a.block_timestamp) / 1000), px, usd: Number(a.volume_in_usd), from: a.tx_from_address, kind: a.kind };
}).sort((a: any, b: any) => a.ts - b.ts);
const firstTrade = tr[0]?.ts ?? now;
let startMatch = 0, endMatch = 0, compared = 0;
const labelRows: any[] = [];
for (const c of candles) {
  const L = c[0];
  if (L + 3600 > now || L < firstTrade - 3600) continue; // the start-hypothesis window [L, L+1h) must be closed and covered
  const inStart = tr.filter((t: any) => t.ts >= L && t.ts < L + 3600);
  const inEnd = tr.filter((t: any) => t.ts >= L - 3600 && t.ts < L);
  if (!inStart.length) continue;
  if (!inEnd.length) inEnd.push({ px: NaN, usd: 0 });
  compared++;
  const rel = (a: number, b: number) => Math.abs(a / b - 1) * 1e4;
  const dS = rel(c[4], inStart.at(-1).px), dE = rel(c[4], inEnd.at(-1).px);
  const vS = inStart.reduce((s: number, t: any) => s + t.usd, 0), vE = inEnd.reduce((s: number, t: any) => s + t.usd, 0);
  if (dS < 1) startMatch++;
  if (dE < 1) endMatch++;
  labelRows.push({ label: new Date(L * 1000).toISOString(), close: c[4], volume: c[5], lastTradeIfStart: inStart.at(-1).px, lastTradeIfEnd: inEnd.at(-1).px, closeDevBpsIfStart: +dS.toFixed(2), closeDevBpsIfEnd: +dE.toFixed(2), volIfStart: +vS.toFixed(2), volIfEnd: +vE.toFixed(2) });
}
// the in-progress candle: under a START label its close is the latest trade so far
const cur = candles.find((c) => c[0] === Math.floor(now / 3600) * 3600);
const lastTr = tr.at(-1);
out.label = {
  inProgressCandle: cur ? { label: new Date(cur[0] * 1000).toISOString(), close: cur[4], latestTradeAt: new Date(lastTr.ts * 1000).toISOString(), latestTradePx: lastTr.px, devBps: +(Math.abs(cur[4] / lastTr.px - 1) * 1e4).toFixed(2) } : null,
  tradeWindow: [new Date(firstTrade * 1000).toISOString(), new Date((lastTr?.ts ?? now) * 1000).toISOString()],
  tradesRead: tr.length, candlesCompared: compared, closeMatchesIfStartLabel: startMatch, closeMatchesIfEndLabel: endMatch,
  // Decisive test: the in-progress candle labelled L already contains a trade at > L, so L is the candle START.
  verdict: cur && lastTr && lastTr.ts > cur[0] && Math.abs(cur[4] / lastTr.px - 1) * 1e4 < 1 && startMatch >= endMatch
    ? "START (a candle labelled L covers [L, L+1h); fetch converts to candle end = L + 3600)"
    : endMatch > startMatch ? "END" : "UNRESOLVED",
  rows: labelRows.slice(-8),
};

// 6. wrong-side pool read with token=<mint> vs default (base)
if (wrongSide) {
  const a = await cg.get(`/onchain/networks/solana/pools/${wrongSide.attributes.address}/ohlcv/hour`, { aggregate: 1, limit: 5, currency: "usd", token: NVDA.mint });
  const b = await cg.get(`/onchain/networks/solana/pools/${wrongSide.attributes.address}/ohlcv/hour`, { aggregate: 1, limit: 5, currency: "usd" });
  save("pool-ohlcv-wrongside-token-mint", a);
  save("pool-ohlcv-wrongside-default", b);
  const ref = candles.reduce((m, c) => (c[0] > m[0] ? c : m))[4];
  out.wrongSide = { pool: wrongSide.attributes.address, name: wrongSide.attributes.name, closeWithTokenMint: a.data.attributes.ohlcv_list[0]?.[4] ?? null, closeDefault: b.data.attributes.ohlcv_list[0]?.[4] ?? null, nvdaxUsdcPoolClose: ref };
}

// 7. /onchain/networks/solana/tokens/{mint}/ohlcv/hour — token-level OHLCV (top pool only; consistency reference)
const tok = await cg.get(`/onchain/networks/solana/tokens/${NVDA.mint}/ohlcv/hour`, { aggregate: 1, limit: 48, currency: "usd" });
hit("/onchain/networks/{network}/tokens/{token}/ohlcv/{timeframe}");
save("token-ohlcv-nvdax", tok);
out.tokenOhlcv = { candles: tok.data.attributes.ohlcv_list.length, lastClose: tok.data.attributes.ohlcv_list[0]?.[4] };

// 8. /onchain/wallets/{addr}/balances — a recent NVDAx buyer from the trades above (public on-chain address)
const buyers = [...new Set(tr.filter((t: any) => t.kind === "buy").reverse().map((t: any) => t.from))].slice(0, 5) as string[];
for (const addr of buyers) {
  const bal = await cg.get(`/onchain/wallets/${addr}/balances`, { networks: "solana" });
  hit("/onchain/wallets/{address}/balances");
  const rows = bal.data?.attributes?.balances ?? [];
  const x = rows.find((r: any) => r.address === NVDA.mint || /xstock|NVDAx/i.test(`${r.symbol} ${r.name ?? ""}`));
  if (x) {
    save("wallet-balances-nvdax-holder", bal);
    out.walletBalances = { address: addr, rows: rows.length, xstockRow: x, rowKeys: Object.keys(x), topKeys: Object.keys(bal.data.attributes) };
    break;
  }
}
out.walletBalances ??= { found: false, triedBuyers: buyers.length };

// 9. /coins/solana/market_chart/range — SOL/USD, the regressor
const sol = await cg.get("/coins/solana/market_chart/range", { vs_currency: "usd", from: now - 2 * 86400, to: now });
hit("/coins/{id}/market_chart/range");
save("sol-range-2d", sol);
const gaps = sol.prices.slice(1).map((p: number[], i: number) => (p[0] - sol.prices[i][0]) / 60000);
out.solRange = { points: sol.prices.length, medianGapMin: gaps.sort((a: number, b: number) => a - b)[Math.floor(gaps.length / 2)] };

// 10. /coins/<xstock-id>/market_chart/range — does an xStock coin id work here (K3 consistency series)?
if (xs) {
  const xr = await cg.get(`/coins/${xs.id}/market_chart/range`, { vs_currency: "usd", from: now - 2 * 86400, to: now });
  save("xstock-coin-range-2d", xr);
  out.xstockCoinRange = { id: xs.id, points: xr.prices?.length ?? 0, lastPrice: xr.prices?.at(-1)?.[1] };
}

// 11. /rwas/{id}/market_chart — the multi-issuer aggregate (a different instrument)
const rm = await cg.get(`/rwas/${NVDA.rwaId}/market_chart`, { vs_currency: "usd", days: 2, interval: "hourly" });
hit("/rwas/{id}/market_chart");
save("rwas-market-chart-2d", rm);
out.rwasMarketChart = { keys: Object.keys(rm), points: rm.tokenized_prices?.length ?? 0, lastPrice: rm.tokenized_prices?.at(-1)?.[1] };

out.distinctEndpoints = [...endpoints];
out.distinctEndpointCount = endpoints.size;
out.calls = cg.summary();
writeFileSync("docs/receipts/spike.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify({ ...out, label: { ...(out.label as any), rows: undefined } }, null, 1));
