// Offline verifier: no network. Anyone with a clone can run `npx tsx scripts/verify_offline.ts` and get PASS/FAIL per check.
//  1. RULE.md hash = the rule hash in data/backtest.json (and the rule-freeze receipt).
//  2. The committed fixture's sha256 = the one data/backtest.json was computed from.
//  3. The backtest recomputed from that fixture equals data/backtest.json, number by number (10 significant digits).
//  4. data/kappa-inputs.csv equals the recomputed rows byte for byte, and κ refitted from the CSV's own columns equals the headline κ.
//  5. Every recorded desk call memo in data/chain/ (and data/calls/): the call JSON's sha256 and memoBody(json) reproduce the memo; if
//     the input snapshot is present, the rule re-run on it reproduces the call JSON byte for byte.
//     A wd1rec record memo: its rule hash = RULE.md, and its backtest hash = data/backtest.json (else: an earlier version, info).
//  6. The backtest's own call for a sealed block equals the sealed call's memo body (the backtest and the seal run the same rule).
// Exit code 0 only when every check passes.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { loadRule } from "../lib/ruleConstants.ts";
import { backtest, kappaCsv, kappaFit, readFixtureGz, stableJson, CSV_COLUMNS } from "../lib/backtest.ts";
import { canonical, memoBody, parseMemo, sha256Hex, type CallJson } from "../lib/canonical.ts";
import { memosInTx } from "../lib/chain.ts";
import { callFromSnapshot, readSnapshotGz, toCallJson } from "../lib/callbuild.ts";

const FIXTURE = "data/fixtures/backtest/inputs.json.gz";
const t0 = Date.now();
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`); };

const rule = loadRule();
const committed = JSON.parse(readFileSync("data/backtest.json", "utf8"));

// 1
check("RULE.md sha256 = data/backtest.json ruleHash", committed.ruleHash === rule.sha256, rule.sha256.slice(0, 16));
const freeze = JSON.parse(readFileSync("docs/receipts/rule-freeze.json", "utf8"));
check("RULE.md sha256 = docs/receipts/rule-freeze.json", JSON.stringify(freeze).includes(rule.sha256));

// 2
const { fx, sha256 } = readFixtureGz(readFileSync(FIXTURE));
check("fixture sha256 = data/backtest.json fixture.sha256", sha256 === committed.fixture.sha256, sha256.slice(0, 16));

// 3
const res = backtest(rule, fx, sha256);
const fresh = JSON.parse(stableJson(res));
const diffs: string[] = [];
let numbers = 0;
function walk(a: unknown, b: unknown, path: string) {
  if (typeof a === "number" || typeof b === "number") { numbers++; if (a !== b) diffs.push(`${path}: committed ${a} vs recomputed ${b}`); return; }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") { if (a !== b) diffs.push(`${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); return; }
  const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
  for (const k of keys) walk((a as any)[k], (b as any)[k], `${path}.${k}`);
}
walk(committed, fresh, "$");
check(`backtest recomputed from the fixture = data/backtest.json (${numbers} numbers compared)`, diffs.length === 0, diffs.slice(0, 5).join("; "));
for (const [label, path] of [
  ["κ", "kappa.kappa.value"], ["κ lo", "kappa.kappa.lo"], ["κ hi", "kappa.kappa.hi"], ["κ_rest", "kappa.kappaRest.value"],
  ["deployed MAE", "deployedPolicy.mae.deployed"], ["B0 MAE", "deployedPolicy.mae.b0"], ["B1 MAE", "deployedPolicy.mae.b1"], ["B2 MAE", "deployedPolicy.mae.b2"],
  ["abstain rate", "k6.abstainRate"], ["non-abstained", "k6.nonAbstained"], ["hit rate", "hitRateNonAbstained.value"],
] as const) {
  // the headline numbers, listed for the reader (each is already inside the global diff above)
  const get = (o: any) => path.split(".").reduce((x, k) => x?.[k], o);
  check(`  ${label} = ${get(committed)}`, get(committed) === get(fresh));
}

// 4
const csv = readFileSync("data/kappa-inputs.csv", "utf8");
check("data/kappa-inputs.csv = recomputed rows (byte for byte)", csv === kappaCsv(res.rows), `${res.rows.length} rows`);
const lines = csv.trim().split("\n");
const head = lines[0].split(",");
check("CSV header is the published column list", head.join(",") === CSV_COLUMNS.join(","));
const col = (name: string) => head.indexOf(name);
const csvRows = lines.slice(1).map((l) => l.split(",")).map((f) => ({ ticker: f[col("ticker")] as any, sBps: Number(f[col("sBps")]), restBps: Number(f[col("restBps")]), S: Number(f[col("S")]) }));
const kf = kappaFit(csvRows)!;
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
check("κ refitted from the CSV alone (WLS, weights 1/σ_k²) = headline κ", rel(-kf.a, committed.kappa.kappa.value) < 1e-6, `${(-kf.a).toFixed(6)} vs ${committed.kappa.kappa.value}`);
check("κ_rest refitted from the CSV alone = headline κ_rest", rel(-kf.c, committed.kappa.kappaRest.value) < 1e-6, `${(-kf.c).toFixed(6)} vs ${committed.kappa.kappaRest.value}`);

// 5 + 6
const chainDirs = ["data/chain"].filter(existsSync);
const callFiles: Record<string, string> = {}; // blockId + cluster → call.json path
for (const d of existsSync("data/rehearsal") ? readdirSync("data/rehearsal") : []) {
  const m = d.match(/^(devnet|mainnet)-(\d{4}-W\d{2})$/);
  if (m && existsSync(`data/rehearsal/${d}/call.json`)) callFiles[`${m[1]}:${m[2]}`] = `data/rehearsal/${d}/`;
}
for (const f of existsSync("data/calls") ? readdirSync("data/calls") : []) {
  const m = f.match(/^(\d{4}-W\d{2})\.call\.json$/);
  if (m) callFiles[`mainnet:${m[1]}`] = `data/calls/${m[1]}.`;
}
let sealed = 0;
for (const dir of chainDirs) {
  for (const f of readdirSync(dir).filter((x) => /^(devnet|mainnet)-.+\.json$/.test(x))) {
    const cluster = f.split("-")[0];
    const tx = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
    for (const memo of memosInTx(tx)) {
      const pm = parseMemo(memo);
      if (pm.kind === "record") {
        // wd1rec|<rule sha256>|<backtest.json sha256>: a timestamp of a backtest result under a rule
        check(`${cluster} wd1rec record memo: rule hash = RULE.md`, pm.ruleSha256 === rule.sha256);
        const now = sha256Hex(readFileSync("data/backtest.json"));
        if (pm.backtestSha256 === now) check(`${cluster} wd1rec record memo: backtest sha256 = data/backtest.json (this exact file was on chain at that block time)`, true, now.slice(0, 16));
        else console.log(`info  ${cluster} wd1rec ${f.slice(0, 20)}…: commits an earlier data/backtest.json (${pm.backtestSha256.slice(0, 16)}); see git history`);
        continue;
      }
      if (pm.kind !== "call") continue;
      if (!/^\d{4}-W\d{2}$/.test(pm.blockId)) { console.log(`info  ${cluster} ${pm.blockId}: K4 memo-size test (call-shaped, not a block), skipped`); continue; }
      const base = callFiles[`${cluster}:${pm.blockId}`];
      if (!base) { check(`${cluster} ${pm.blockId} call memo has its call.json`, false, f); continue; }
      sealed++;
      const bytes = readFileSync(`${base}call.json`);
      const call: CallJson = JSON.parse(bytes.toString("utf8"));
      check(`${cluster} ${pm.blockId}: sha256(call.json) = memo sha256`, sha256Hex(bytes) === pm.sha256 && sha256Hex(canonical(call)) === pm.sha256, pm.sha256.slice(0, 16));
      check(`${cluster} ${pm.blockId}: memoBody(call.json) = memo call field`, memoBody(call) === pm.body, pm.body);
      if (existsSync(`${base}inputs.json.gz`)) {
        const { snap, sha256: inSha } = readSnapshotGz(readFileSync(`${base}inputs.json.gz`));
        check(`${cluster} ${pm.blockId}: sha256(inputs snapshot) = call.inputsSha256`, inSha === call.inputsSha256);
        const { calls } = callFromSnapshot(rule, snap);
        const re = toCallJson(rule, calls.at(-1)!, { builtAt: Date.parse(call.builtAtUtc) / 1000, cluster: call.cluster, replay: call.replay, inputsSha256: inSha, blockId: call.blockId });
        check(`${cluster} ${pm.blockId}: the rule re-run on the snapshot reproduces call.json byte for byte`, canonical(re) === bytes.toString("utf8"));
      } else console.log(`info  ${cluster} ${pm.blockId}: inputs snapshot not in this clone (rehearsal snapshots are gitignored); hash + memo checks only`);
      const bt = res.calls.find((x) => x.block === pm.blockId);
      if (bt) {
        const body = memoBody({ items: bt.items.map((it) => ({ ticker: it.t, shat: it.shat, lo: it.lo, hi: it.hi })) as any });
        check(`${cluster} ${pm.blockId}: the backtest's call = the sealed call (same rule, same data)`, body === pm.body, body);
        // the sealed JSON is at canonical precision (bps to 0.1): format the backtest's values with the same serializer, then compare exactly
        const canon = (x: number | null) => (x === null ? null : JSON.parse(canonical({ model: x })).model);
        const bad = call.items.filter((it) => canon(bt.items.find((x) => x.t === it.ticker)?.model ?? null) !== it.model);
        check(`${cluster} ${pm.blockId}: backtest model values = sealed call model values (at the sealed 0.1-bps precision)`, bad.length === 0, bad.map((x) => x.ticker).join(","));
      }
    }
  }
}
check("at least one recorded desk call memo verified (data/chain/)", sealed > 0, `${sealed} verified`);

console.log(`\n${fail === 0 ? "PASS" : "FAIL"} verify_offline: ${pass} passed, ${fail} failed, ${((Date.now() - t0) / 1000).toFixed(1)} s, no network`);
process.exit(fail === 0 ? 0 : 1);
