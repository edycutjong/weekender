// E1b backtest of the frozen rule. Every number on /method, the README and the video comes from the file this writes (R8).
//   npx tsx scripts/backtest.ts                 run on the committed fixture data/fixtures/backtest/inputs.json.gz (no network)
//   npx tsx scripts/backtest.ts --cut [--last-block 2026-W49]
//                                               re-cut that fixture from data/raw/ first (scripts/fetch.ts output), then run
// Writes data/backtest.json, data/kappa-inputs.csv and prints K6 + the headline switch. κ and its interval are printed whatever they are.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadRule } from "../lib/ruleConstants.ts";
import { loadPools, loadSol, RAW } from "../lib/rawstore.ts";
import { weekendsBetween, FIRST_SUNDAY } from "../lib/calendar.ts";
import { backtest, cutFixture, fixtureBytes, kappaCsv, readFixtureGz, stableJson } from "../lib/backtest.ts";
import { HOUR } from "../lib/stitch.ts";
import type { Ticker } from "../lib/tickers.ts";

export const FIXTURE = "data/fixtures/backtest/inputs.json.gz";
const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const t0 = Date.now();
const rule = loadRule();
const c = rule.constants;

if (process.argv.includes("--cut")) {
  const raw = new Map(c.tickers.map((t) => [t, loadPools(t)] as [Ticker, ReturnType<typeof loadPools>]));
  const sol = loadSol();
  const coin = new Map(c.tickers.map((t) => {
    const f = `${RAW}/coin/${t}.json`;
    const pts: [number, number][] = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")).prices.map(([ms, p]: number[]) => [Math.floor(ms / 1000), p]) : [];
    return [t, pts] as [Ticker, [number, number][]];
  }));
  // the last block whose whole outcome ladder is inside the raw store (and in the past)
  const dataEnd = Math.min(Date.now() / 1000, sol.at(-1)![0], ...c.tickers.map((t) => Math.max(0, ...raw.get(t)!.filter((p) => c.pools.primaryQuotes.includes(p.quote)).map((p) => (p.ohlcv.at(-1)?.[0] ?? 0) + HOUR))));
  const all = weekendsBetween(FIRST_SUNDAY, new Date(dataEnd * 1000).toISOString().slice(0, 10));
  const lastBlock = arg("--last-block") ?? all.filter((w) => w.O + (c.outcome.ladderSteps + 1) * HOUR <= dataEnd).at(-1)!.id;
  const fx = cutFixture(rule, lastBlock, raw, sol, coin, new Date().toISOString().replace(/\.\d+Z$/, "Z"));
  const { sha256, gz } = fixtureBytes(fx);
  mkdirSync("data/fixtures/backtest", { recursive: true });
  writeFileSync(FIXTURE, gz);
  const nPools = Object.values(fx.pools).reduce((s, p) => s + p.length, 0);
  console.log(`fixture cut: last block ${lastBlock} (cutoff ${new Date(fx.cutoff * 1000).toISOString()}), ${nPools} pools, ${fx.sol.length} SOL points, ${(gz.length / 1e6).toFixed(1)} MB gz, sha256 ${sha256}`);
}

if (!existsSync(FIXTURE)) throw new Error(`${FIXTURE} missing: run with --cut after scripts/fetch.ts`);
const { fx, sha256 } = readFixtureGz(readFileSync(FIXTURE));
const res = backtest(rule, fx, sha256);
const json = stableJson(res);
writeFileSync("data/backtest.json", json);
writeFileSync("data/kappa-inputs.csv", kappaCsv(res.rows));
const secs = ((Date.now() - t0) / 1000).toFixed(1);

const f2 = (x: number | null | undefined, d = 2) => (x === null || x === undefined || !Number.isFinite(x) ? "n/a" : x.toFixed(d));
const k = res.kappa as any;
console.log(`\nrule ${rule.hash8} · fixture ${sha256.slice(0, 8)} · weekends ${res.weekends.first} → ${res.weekends.last} (${res.weekends.count}); evaluated weekends ${res.weekends.evaluated} from ${res.weekends.firstEvaluated}`);
console.log(`\nCLAIM: ${res.claim}`);
console.log(`κ = ${f2(k.kappa?.value, 3)} [${f2(k.kappa?.lo, 3)}, ${f2(k.kappa?.hi, 3)}] · κ_rest = ${f2(k.kappaRest?.value, 3)} [${f2(k.kappaRest?.lo, 3)}, ${f2(k.kappaRest?.hi, 3)}] · n ${k.n} rows, ${k.weekends} weekends, ${k.tickers} tickers`);
const d = res.deployedPolicy as any;
console.log(`\nDeployed-policy MAE (abstain = 0) over ${d.n} rows: rule ${f2(d.mae.deployed, 1)} · B0 ${f2(d.mae.b0, 1)} · B1 ${f2(d.mae.b1, 1)} · B2 ${f2(d.mae.b2, 1)} bps`);
for (const b of ["b0", "b1", "b2"]) console.log(`  rule − ${b.toUpperCase()}: ${f2(d.diffVs[b].value, 2)} [${f2(d.diffVs[b].lo, 2)}, ${f2(d.diffVs[b].hi, 2)}] ${d.diffVs[b].beats ? "BEATS" : d.diffVs[b].loses ? "LOSES" : "no difference"}`);
console.log(`\nK6: ${res.k6.evaluatedRows} evaluated ticker-weekends · ${res.k6.nonAbstained} non-abstained · abstain rate ${f2((res.k6.abstainRate ?? NaN) * 100, 1)}%`);
console.log(`hit rate (non-abstained): ${res.hitRateNonAbstained ? `${f2(res.hitRateNonAbstained.value * 100, 1)}% [${f2(res.hitRateNonAbstained.lo * 100, 1)}, ${f2(res.hitRateNonAbstained.hi * 100, 1)}]` : "n/a (no non-abstained call)"}`);
const ib = res.inBand;
console.log(`in-band coverage: ${ib.pooled ? `${f2(ib.pooled.value * 100, 1)}% [${f2(ib.pooled.lo * 100, 1)}, ${f2(ib.pooled.hi * 100, 1)}] of ${ib.pooled.n}` : "n/a"} (nominal ${f2(ib.nominal * 100, 0)}%; ${ib.unbanded.n} rows without a band: ${ib.unbanded.weekends.join(" ")}) · per ticker ${Object.entries(ib.perTicker).map(([t, x]: [string, any]) => `${t} ${f2((x.coverage ?? NaN) * 100, 0)}%`).join(" ")}`);
const ex = res.exclusions;
console.log(`K2 gated rate (data-quality + outcome-unavailable / ticker-weekends with data): max ${f2(Math.max(...Object.values(ex.perTicker).map((x: any) => x.gatedRate)) * 100, 1)}% · reasons ${JSON.stringify(ex.gatedReasons)} · ${res.robustness.allSixTickers.note}`);
console.log(`β control: ${res.betaDarkVsOpen.reading}`);
console.log(`\nHEADLINE SWITCH: ${res.headline.switchApplied ? "APPLIED" : "not applied (yet)"} → lead with ${res.headline.lead}`);
console.log(`  deployed beats B0: ${res.headline.deployedBeatsB0} · beats B2: ${res.headline.deployedBeatsB2} · abstain > 70%: ${res.headline.abstainOver70} · live-call majority abstain: pending 2026-W50`);
console.log(`\nwrote data/backtest.json (${(json.length / 1e3).toFixed(0)} kB), data/kappa-inputs.csv (${res.rows.length} rows) in ${secs} s`);
