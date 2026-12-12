// Re-pull a random sample of pool-hours from CoinGecko with YOUR OWN key and compare them with the committed backtest fixture.
//   COINGECKO_API_KEY=<your Pro/Analyst key> npx tsx scripts/refetch_sample.ts [--n 20] [--seed 123] [--record]
// Same request as scripts/fetch.ts: /onchain/networks/solana/pools/{pool}/ohlcv/hour, aggregate=1, currency=usd, token=<xStock mint>.
// Prints every sampled candle and the max |Δ| of close (bps) and of volume (%). --record writes docs/receipts/refetch-sample.json.
// The key is read from the environment (or ~/.config/coingecko/coingecko.env); it is never printed or written.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CoinGecko } from "../lib/cg.ts";
import { readFixtureGz } from "../lib/backtest.ts";
import { mulberry32 } from "../lib/stats.ts";
import { TICKERS } from "../lib/tickers.ts";
import { HOUR } from "../lib/stitch.ts";

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const n = Number(arg("--n") ?? 20);
const seed = Number(arg("--seed") ?? Math.floor(Math.random() * 2 ** 31));
const rnd = mulberry32(seed);
const { fx, sha256 } = readFixtureGz(readFileSync("data/fixtures/backtest/inputs.json.gz"));

// sample uniformly over every (pool, candle) of the primary series' candidate pools (USDC/USDT quote) in the fixture
const universe: { ticker: string; mint: string; addr: string; quote: string; k: number[] }[] = [];
for (const [ticker, pools] of Object.entries(fx.pools)) {
  const mint = TICKERS.find((x) => x.ticker === ticker)!.mint;
  for (const p of pools) if (p.quote === "USDC" || p.quote === "USDT") for (const k of p.ohlcv) universe.push({ ticker, mint, addr: p.addr, quote: p.quote, k });
}
const picks = Array.from({ length: n }, () => universe[Math.floor(rnd() * universe.length)]);
console.log(`fixture ${sha256.slice(0, 16)} · ${universe.length} primary pool-hours · sampling ${n} with seed ${seed}\n`);

const cg = new CoinGecko({ rpm: 200 });
const rows: unknown[] = [];
let maxClose = 0, maxVol = 0, maxOhlc = 0, exact = 0, missing = 0;
for (const p of picks) {
  const r = await cg.get(`/onchain/networks/solana/pools/${p.addr}/ohlcv/hour`, { aggregate: 1, limit: 3, currency: "usd", token: p.mint, before_timestamp: p.k[0] + 2 * HOUR });
  const got = ((r.data?.attributes?.ohlcv_list ?? []) as number[][]).find((x) => x[0] === p.k[0]);
  const at = new Date(p.k[0] * 1000).toISOString().slice(0, 16) + "Z";
  if (!got) { missing++; console.log(`MISSING ${p.ticker} ${p.addr.slice(0, 8)}… ${at}: no candle with that label in the response`); rows.push({ ...p, got: null }); continue; }
  const dClose = Math.abs(Math.log(got[4] / p.k[4])) * 1e4;
  const dVol = p.k[5] ? Math.abs(got[5] / p.k[5] - 1) * 100 : got[5] ? Infinity : 0;
  const dOhlc = Math.max(...[1, 2, 3, 4].map((i) => Math.abs(Math.log(got[i] / p.k[i])) * 1e4));
  maxOhlc = Math.max(maxOhlc, dOhlc);
  if (got.every((v, i) => v === p.k[i])) exact++;
  maxClose = Math.max(maxClose, dClose); maxVol = Math.max(maxVol, dVol);
  console.log(`${p.ticker.padEnd(6)} ${p.addr.slice(0, 8)}… ${at}  close fixture ${p.k[4].toPrecision(8)} now ${got[4].toPrecision(8)}  Δ ${dClose.toFixed(3)} bps  vol Δ ${dVol.toFixed(2)}%  max OHLC Δ ${dOhlc.toFixed(4)} bps${got.every((v, i) => v === p.k[i]) ? "" : "  (not bit-identical)"}`);
  rows.push({ ticker: p.ticker, pool: p.addr, labelUtc: at, fixture: p.k, refetched: got, closeDeltaBps: dClose, ohlcMaxDeltaBps: dOhlc, volDeltaPct: dVol });
}
const note = "Sample = primary-series (USDC/USDT) pool-hours only. The stitcher reads close, high, low and volume of a candle, never open (lib/stitch.ts); high/low enter only the per-hour noise column. Quote as: N/20 candles identical, max close and volume deltas, and which fields of the others moved.";
const summary = { note, ranAtUtc: new Date().toISOString(), fixtureSha256: sha256, seed, sampled: n, identical: exact, missing, maxCloseDeltaBps: maxClose, maxOhlcDeltaBps: maxOhlc, maxVolumeDeltaPct: maxVol, requests: cg.log.length };
console.log(`\n${exact}/${n} candles identical · ${missing} missing · max |Δ close| ${maxClose.toFixed(3)} bps · max |Δ OHLC| ${maxOhlc.toFixed(4)} bps · max |Δ volume| ${maxVol.toFixed(2)}% · ${cg.log.length} requests`);
if (process.argv.includes("--record")) {
  mkdirSync("docs/receipts", { recursive: true });
  writeFileSync("docs/receipts/refetch-sample.json", JSON.stringify({ ...summary, rows }, null, 1) + "\n");
  console.log("wrote docs/receipts/refetch-sample.json");
}
