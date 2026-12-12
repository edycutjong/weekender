// K0a raw fetch: every USDC/USDT/SOL-paired pool's hourly OHLCV for the six tickers + MSTRx, SOL/USD,
// and the two consistency series (xStock coin market_chart/range, rwas hourly market_chart) into data/raw/.
// data/raw/ is gitignored (large); the run summary is written to logs/fetch-summary.json and committed.
// Usage: tsx scripts/fetch.ts [--since 2025-06-01] [--only NVDAx,SPYx]
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { CoinGecko } from "../lib/cg.ts";
import { TICKERS, WSOL, type TickerInfo } from "../lib/tickers.ts";
import { USDC, USDT } from "../lib/quotes.ts";

const args = process.argv.slice(2);
const arg = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const SINCE = Math.floor(Date.parse((arg("--since") ?? "2025-06-01") + "T00:00:00Z") / 1000);
const ONLY = arg("--only")?.split(",");
const RESUME = args.includes("--resume");
const REUSE_LISTS = args.includes("--reuse-lists"); // reuse data/raw/pools/<T>-list.json from an earlier run // skip pools whose OHLCV file is already on disk
const MAX_PAGES = 100; // the key allows > 10 pages (spike: page 11 = HTTP 200); dead pools sort last, so page to exhaustion
const RAW = "data/raw";
for (const d of ["pools", "ohlcv", "coin", "rwa"]) mkdirSync(`${RAW}/${d}`, { recursive: true });
mkdirSync("logs", { recursive: true });

const cg = new CoinGecko({ rpm: 400 });
const startedAt = new Date().toISOString();
const NOW = Math.floor(Date.now() / 1000);

interface PoolRow {
  ticker: string; addr: string; name: string; dex: string; side: "base" | "quote";
  otherMint: string; quote: "USDC" | "USDT" | "SOL" | "OTHER"; reserveUsd: number; createdAt: string; vol24: number;
}

function quoteOf(mint: string): PoolRow["quote"] {
  if (mint === USDC) return "USDC";
  if (mint === USDT) return "USDT";
  if (mint === WSOL) return "SOL";
  return "OTHER";
}

async function listPools(t: TickerInfo): Promise<{ pools: PoolRow[]; pages: number }> {
  const pools: PoolRow[] = [];
  let pages = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await cg.get(`/onchain/networks/solana/tokens/${t.mint}/pools`, {
      page, include: "base_token,quote_token", sort: "h24_volume_usd_liquidity_desc", include_inactive_source: true,
    });
    pages++;
    writeFileSync(`${RAW}/pools/${t.ticker}-p${page}.json`, JSON.stringify(r));
    for (const d of r.data ?? []) {
      const base = d.relationships.base_token.data.id.replace(/^solana_/, "");
      const quote = d.relationships.quote_token.data.id.replace(/^solana_/, "");
      if (base !== t.mint && quote !== t.mint) continue;
      const side = base === t.mint ? "base" : "quote";
      const other = side === "base" ? quote : base;
      pools.push({
        ticker: t.ticker, addr: d.attributes.address, name: d.attributes.name, dex: d.relationships.dex?.data?.id ?? "",
        side, otherMint: other, quote: quoteOf(other), reserveUsd: Number(d.attributes.reserve_in_usd ?? 0),
        createdAt: d.attributes.pool_created_at, vol24: Number(d.attributes.volume_usd?.h24 ?? 0),
      });
    }
    if ((r.data ?? []).length < 20) break;
  }
  return { pools, pages };
}

async function poolOhlcv(t: TickerInfo, p: PoolRow) {
  const file = `${RAW}/ohlcv/${t.ticker}/${p.addr}.json`;
  if (RESUME && existsSync(file)) {
    const o = JSON.parse(readFileSync(file, "utf8")).ohlcv as number[][];
    return { calls: 0, candles: o.length, first: o[0]?.[0] ?? null, last: o.at(-1)?.[0] ?? null, resumed: true };
  }
  const all = new Map<number, number[]>();
  let before = NOW;
  let calls = 0, emptyPages = 0;
  let meta: unknown = null;
  // One request covers at most ~56 days whatever `limit` says (probe 2026-12-12: before=2026-10-16 → 2026-08-20…10-15, 714 candles),
  // and a quiet pool returns short or empty pages mid-history. So page by TIME back to the pool's creation, never stop on a short page.
  const stopAt = Math.max(SINCE, Math.floor(Date.parse(p.createdAt) / 1000) - 86400);
  while (before > stopAt) {
    const r = await cg.get(`/onchain/networks/solana/pools/${p.addr}/ohlcv/hour`, {
      aggregate: 1, limit: 1000, currency: "usd", token: t.mint, before_timestamp: before,
    });
    calls++;
    meta ??= r.meta;
    const list: number[][] = r.data?.attributes?.ohlcv_list ?? [];
    for (const c of list) all.set(c[0], c);
    if (list.length) before = Math.min(...list.map((c) => c[0])) - 1;
    else { emptyPages++; before -= 50 * 86400; }
  }
  const ohlcv = [...all.values()].sort((a, b) => a[0] - b[0]);
  writeFileSync(`${RAW}/ohlcv/${t.ticker}/${p.addr}.json`, JSON.stringify({ ...p, mint: t.mint, meta, fetchedAt: new Date().toISOString(), ohlcv }));
  return { calls, emptyPages, candles: ohlcv.length, first: ohlcv[0]?.[0] ?? null, last: ohlcv.at(-1)?.[0] ?? null };
}

/** /coins/{id}/market_chart/range in ≤ 89-day windows (hourly granularity). */
async function coinRange(id: string, file: string) {
  const prices = new Map<number, number>();
  let calls = 0;
  for (let from = SINCE; from < NOW; from += 89 * 86400) {
    const to = Math.min(from + 89 * 86400, NOW);
    const r = await cg.get(`/coins/${id}/market_chart/range`, { vs_currency: "usd", from, to });
    calls++;
    for (const [ms, px] of r.prices ?? []) prices.set(ms, px);
  }
  const rows = [...prices.entries()].sort((a, b) => a[0] - b[0]);
  writeFileSync(file, JSON.stringify({ id, fetchedAt: new Date().toISOString(), prices: rows }));
  return { calls, points: rows.length, first: rows[0]?.[0] ?? null, last: rows.at(-1)?.[0] ?? null };
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  const q = [...items];
  await Promise.all(Array.from({ length: n }, async () => { for (let x; (x = q.shift()) !== undefined; ) await fn(x); }));
}

const summary: any = { startedAt, since: new Date(SINCE * 1000).toISOString(), tickers: {} };
const tickers = TICKERS.filter((t) => !ONLY || ONLY.includes(t.ticker));

// SOL/USD (the regressor) from the coins endpoint, not from a SOL pool (probe: the SOL token OHLCV came from a junk pool).
summary.sol = await coinRange("solana", `${RAW}/sol.json`);
console.log("SOL", summary.sol);

for (const t of tickers) {
  mkdirSync(`${RAW}/ohlcv/${t.ticker}`, { recursive: true });
  const listFile = `${RAW}/pools/${t.ticker}-list.json`;
  const { pools, pages } = REUSE_LISTS && existsSync(listFile) ? { pools: JSON.parse(readFileSync(listFile, "utf8")) as PoolRow[], pages: 0 } : await listPools(t);
  const admitted = pools.filter((p) => p.quote !== "OTHER");
  const s: any = {
    poolPages: pages, poolsListed: pools.length, poolsAdmittedForFetch: admitted.length,
    poolsSkippedOtherPair: pools.length - admitted.length,
    byQuote: Object.fromEntries(["USDC", "USDT", "SOL"].map((q) => [q, admitted.filter((p) => p.quote === q).length])),
    wrongSideAdmitted: admitted.filter((p) => p.side === "quote").length, pools: [] as any[],
  };
  writeFileSync(`${RAW}/pools/${t.ticker}-list.json`, JSON.stringify(pools));
  await pool(admitted, 4, async (p) => {
    const r = await poolOhlcv(t, p);
    s.pools.push({ addr: p.addr, quote: p.quote, side: p.side, dex: p.dex, reserveUsd: Math.round(p.reserveUsd), ...r });
  });
  // Consistency series for K3: the xStock coin's own CoinGecko series + the rwas aggregate (a different instrument).
  const rwa = await cg.get(`/rwas/${t.rwaId}`, { tokens: true });
  const coin = (rwa.tokens ?? []).find((x: any) => x.platforms?.solana === t.mint);
  s.coinId = coin?.id ?? null;
  if (coin) s.coin = await coinRange(coin.id, `${RAW}/coin/${t.ticker}.json`);
  const rm = await cg.get(`/rwas/${t.rwaId}/market_chart`, { vs_currency: "usd", days: 90, interval: "hourly" });
  writeFileSync(`${RAW}/rwa/${t.ticker}.json`, JSON.stringify(rm));
  s.rwaPoints = (rm.tokenized_prices ?? []).length;
  summary.tickers[t.ticker] = s;
  console.log(t.ticker, { pages, listed: pools.length, admitted: admitted.length, byQuote: s.byQuote, coinId: s.coinId, calls: cg.log.length });
}

summary.finishedAt = new Date().toISOString();
summary.calls = cg.summary();
summary.wallMinutes = +((Date.parse(summary.finishedAt) - Date.parse(startedAt)) / 60000).toFixed(1);
writeFileSync(`logs/fetch-summary${ONLY ? "-" + ONLY.join("-") : ""}.json`, JSON.stringify(summary, null, 1));
writeFileSync(`${RAW}/fetch-calllog.json`, JSON.stringify(cg.log));
console.log("DONE", summary.calls, "wall min", summary.wallMinutes);
