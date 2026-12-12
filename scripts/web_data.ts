// Build data/web/weekends.json: the compact, page-ready view of the committed backtest fixture.
// Every number here is either copied from data/backtest.json (the call, the outcome, the baselines) or derived from the same fixture
// (the hourly traces, SOL path, weekend DEX volume, CoinGecko coin price at the anchor). No network, no key.
//   npx tsx scripts/web_data.ts            → writes data/web/weekends.json and prints the consistency checks
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { loadRule, stitchParams } from "../lib/ruleConstants.ts";
import { readFixtureGz } from "../lib/backtest.ts";
import { weekendsThrough } from "../lib/calendar.ts";
import { stitch, HOUR, type RawPool } from "../lib/stitch.ts";
import { solAt } from "../lib/quality.ts";
import { featured } from "../lib/featured.ts";

const rule = loadRule();
const c = rule.constants;
const FIXTURE = "data/fixtures/backtest/inputs.json.gz";
const { fx, sha256: fixtureSha } = readFixtureGz(readFileSync(FIXTURE));
const btText = readFileSync("data/backtest.json", "utf8");
const bt = JSON.parse(btText);
if (bt.ruleHash !== rule.sha256) throw new Error("backtest.json was built by another rule");
if (bt.fixture.sha256 !== fixtureSha) throw new Error("backtest.json was built from another fixture");

const r1 = (x: number) => Math.round(x * 10) / 10;
const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z");
const weekends = weekendsThrough(fx.lastBlock);
const tickers: string[] = c.tickers;
const rowsBy = new Map<string, any>(bt.rows.map((r: any) => [`${r.block}|${r.ticker}`, r]));
const evaluated = [...new Set(bt.rows.map((r: any) => r.block as string))];

const out: any[] = [];
let maxAGap = 0, maxOGap = 0;
for (const w of weekends) {
  if (!evaluated.includes(w.id)) continue;
  const end = w.O + 2 * HOUR;
  const hours: number[] = [];
  for (let t = w.F; t <= end; t += HOUR) hours.push(t);
  const solF = solAt(fx.sol, w.F, c.staleMaxMin);
  const sol = hours.map((t) => { const v = solAt(fx.sol, t, c.staleMaxMin); return v && solF ? r1(1e4 * Math.log(v / solF)) : null; });
  const items: Record<string, any> = {};
  for (const t of tickers) {
    const row = rowsBy.get(`${w.id}|${t}`);
    if (!row) continue;
    const s = stitch(fx.pools[t] as RawPool[], stitchParams(c, "primary"), end);
    const trace: (number | null)[] = [], stale: number[] = [];
    let vol = 0;
    hours.forEach((h, k) => {
      const r = s.byTs.get(h);
      if (!r || r[4] > c.staleMaxMin) { trace.push(null); return; }
      trace.push(r1(1e4 * Math.log(r[1] / row.pF)));
      if (r[4] > 0) stale.push(k);
      if (h > w.F && h <= w.open) vol += r[2];
    });
    const kA = (w.A - w.F) / HOUR, kO = (Date.parse(row.oUsedUtc) / 1000 - w.F) / HOUR;
    const aBps = 1e4 * Math.log(row.pA / row.pF), oBps = 1e4 * Math.log(row.pO / row.pF);
    if (trace[kA] !== null) maxAGap = Math.max(maxAGap, Math.abs((trace[kA] as number) - aBps));
    if (trace[kO] !== null) maxOGap = Math.max(maxOGap, Math.abs((trace[kO] as number) - oBps));
    // the display trace is pinned to the call's own P(A) and P(O) at those two hours (they come from the truncated stitches the rule used)
    trace[kA] = r1(aBps); trace[kO] = r1(oBps);
    const coin = (fx.coin[t] ?? []).filter(([ts]: [number, number]) => ts <= w.A && ts > w.A - 2 * HOUR).at(-1);
    const oTs = Date.parse(row.oUsedUtc) / 1000;
    const coinO = (fx.coin[t] ?? []).filter(([ts]: [number, number]) => ts <= oTs && ts > oTs - 2 * HOUR).at(-1);
    items[t] = {
      trace, stale, kA, kO,
      volUsdWhileShut: Math.round(vol),
      coinAtA: coin ? { ts: iso(coin[0]), usd: +coin[1].toPrecision(8), gapBps: r1(1e4 * Math.log(row.pA / coin[1])) } : null,
      // CoinGecko's own xStock price over the same anchor → outcome-hour span: an independent cross-check of S
      coinSnapBps: coin && coinO ? r1(1e4 * Math.log(coinO[1] / coin[1])) : null,
      pF: row.pF, pA: row.pA, pO: row.pO, oUsedUtc: row.oUsedUtc, substituted: row.substituted, fresh: row.fresh,
      rBps: r1(row.rBps), rSolBps: r1(row.rSolBps), beta: +row.beta.toPrecision(6), sBps: r1(row.sBps), restBps: r1(row.restBps),
      S: r1(row.S), model: r1(row.model), status: row.status, shat: row.shat === null ? null : r1(row.shat), deployed: r1(row.deployed),
      lo: row.lo === null ? null : r1(row.lo), hi: row.hi === null ? null : r1(row.hi), floorBps: row.floorBps,
      b1: r1(row.b1), b2: r1(row.b2),
      err: { model: r1(Math.abs(row.S - row.deployed)), b0: r1(Math.abs(row.S)), b1: r1(Math.abs(row.S - row.b1)), b2: r1(Math.abs(row.S - row.b2)) },
    };
  }
  const any = bt.rows.find((r: any) => r.block === w.id);
  out.push({
    id: w.id, sunday: w.sunday, F: iso(w.F), A: iso(w.A), open: iso(w.open), O: iso(w.O), darkStart: iso(w.darkStart),
    holidayMonday: any.holidayMonday, season: any.season, hours: hours.length,
    fit: { ahat: +any.ahat.toPrecision(6), chat: +any.chat.toPrecision(6), b2hat: +any.b2hat.toPrecision(6) },
    sol, items,
  });
}

// The CoinGecko endpoints behind every number on the pages (ids recorded at fetch time in data/raw/coin/*.json, gitignored → copied here).
const coinIds: Record<string, string | null> = {};
for (const t of tickers) {
  const f = `data/raw/coin/${t}.json`;
  coinIds[t] = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).id ?? null : null;
}
const pools: Record<string, { addr: string; quote: string; dex: string; reserveUsd: number; candles: number }[]> = {};
for (const t of tickers)
  pools[t] = (fx.pools[t] as RawPool[]).filter((p) => c.pools.primaryQuotes.includes(p.quote))
    .map((p) => ({ addr: p.addr, quote: p.quote, dex: p.dex, reserveUsd: Math.round(p.reserveUsd), candles: p.ohlcv.length }))
    .sort((a, b) => b.reserveUsd - a.reserveUsd);
const feat = featured(bt.rows.map((r: any) => ({ block: r.block, i: r.i, ticker: r.ticker, sBps: r.sBps, S: r.S, deployed: r.deployed })), tickers);
const web = {
  v: 1,
  generatedBy: "scripts/web_data.ts",
  ruleHash: rule.sha256,
  fixtureSha256: fixtureSha,
  backtestSha256: createHash("sha256").update(btText).digest("hex"),
  tickers, coinIds, pools, fixtureCutoffUtc: bt.fixture.cutoffUtc, fixtureCutAtUtc: bt.fixture.cutAtUtc, weekends: out, featured: feat,
};
mkdirSync("data/web", { recursive: true });
const json = JSON.stringify(web);
writeFileSync("data/web/weekends.json", json);
console.log(`weekends.json: ${out.length} weekends × ${tickers.length} tickers, ${(json.length / 1024).toFixed(0)} KB`);
console.log(`display stitch vs the call's own prices: max |Δ| at A ${maxAGap.toFixed(2)} bps, at O ${maxOGap.toFixed(2)} bps (pinned to the call's values)`);
console.log(`featured: largest SOL-explained ${feat.largestSol?.block} ${feat.largestSol?.ticker} ${feat.largestSol?.value.toFixed(1)} bps; largest model error ${feat.largestError?.block} ${feat.largestError?.ticker} ${feat.largestError?.value.toFixed(1)} bps`);
