// The seal → score rehearsal on a replayed past weekend, end to end, using the SAME scripts the live seal uses:
//   1 rule_memo (wd1rule|<sha256>) · 2 seal --replay · 3 ledger read-back · 4 score --rehearsal · 5 recompute (call bytes, inputs, call from the
//   stored snapshot, memo body) · receipt docs/receipts/rehearsal-<cluster>.json (localnet: data/rehearsal/, an ephemeral validator proves code paths, not time)
//   tsx scripts/rehearse.ts --cluster devnet [--block 2026-W49] [--crash-after-send]
//   --crash-after-send: the first seal run exits right after broadcast; the re-run must settle seal.pending.json and finalise the SAME signature
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { loadRule } from "../lib/ruleConstants.ts";
import { readSnapshotGz, callFromSnapshot, toCallJson } from "../lib/callbuild.ts";
import { canonical, memoBody, sha256Hex } from "../lib/canonical.ts";

const args = process.argv.slice(2);
const opt = (k: string, d: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const cluster = opt("--cluster", "devnet");
const block = opt("--block", "2026-W49");
if (cluster === "mainnet") throw new Error("rehearsals never run on mainnet");
const sh = (script: string, ...a: string[]) => { console.log(`\n$ tsx scripts/${script} ${a.join(" ")}`); const out = execFileSync("npx", ["tsx", `scripts/${script}`, ...a], { encoding: "utf8" }); console.log(out.trim().split("\n").slice(-8).join("\n")); return out; };
const rule = loadRule();
const dir = `data/rehearsal/${cluster}-${block}/`;
const ruleReceipt = cluster === "localnet" ? "data/rehearsal/localnet-rule.json" : "docs/receipts/rule-freeze.json";

const ruleDone = existsSync(ruleReceipt) && JSON.parse(readFileSync(ruleReceipt, "utf8")).chain?.[cluster];
if (!ruleDone) sh("rule_memo.ts", "--cluster", cluster);
// --crash-after-send: the first seal run is killed right after broadcast; the second run must settle seal.pending.json from chain and finalise the SAME signature.
const crashTest = args.includes("--crash-after-send");
let recovery: { crashedExit: number | null; pendingSignature: string; finalSignature?: string } | null = null;
if (crashTest && existsSync(`${dir}seal.json`)) throw new Error(`--crash-after-send needs an unsealed block; ${dir}seal.json exists`);
if (crashTest) {
  let code: number | null = 0;
  try { execFileSync("npx", ["tsx", "scripts/seal.ts", "--block", block, "--cluster", cluster, "--replay"], { encoding: "utf8", env: { ...process.env, WD_REHEARSAL_CRASH_AFTER_SEND: "1" } }); }
  catch (e: any) { code = e.status; console.log(String(e.stdout ?? "").trim().split("\n").slice(-3).join("\n")); }
  if (code !== 75 || !existsSync(`${dir}seal.pending.json`)) throw new Error(`crash run: expected exit 75 with seal.pending.json, got exit ${code}`);
  recovery = { crashedExit: code, pendingSignature: JSON.parse(readFileSync(`${dir}seal.pending.json`, "utf8")).signature };
}
if (!existsSync(`${dir}seal.json`)) sh("seal.ts", "--block", block, "--cluster", cluster, "--replay");
sh("ledger.ts", "--cluster", cluster);
sh("score.ts", "--block", block, "--cluster", cluster, "--rehearsal", "--no-fetch");

const file = readFileSync(`${dir}call.json`, "utf8");
const stored = JSON.parse(file);
const seal = JSON.parse(readFileSync(`${dir}seal.json`, "utf8"));
const score = JSON.parse(readFileSync(`${dir}score.json`, "utf8"));
const ruleSeal = JSON.parse(readFileSync(ruleReceipt, "utf8")).chain[cluster];
const ledger = JSON.parse(readFileSync(cluster === "localnet" ? "data/rehearsal/chain/ledger-localnet.json" : `data/chain/ledger-${cluster}.json`, "utf8"));
const checks: Record<string, boolean> = {
  "call.json bytes hash to the memo's sha256 field": sha256Hex(file) === seal.callSha256 && seal.memo.endsWith(`sha256:${seal.callSha256}`),
  "call.json is canonical (re-serialising changes nothing)": canonical(stored) === file,
  "memoBody(call.json) equals the memo's call field": seal.memo.split("|")[4] === memoBody(stored),
  "the memo carries the frozen rule hash": seal.memo.split("|")[3] === rule.hash8 && stored.ruleHash === rule.sha256,
  "ledger lists the rule memo and the call memo": ledger.rows.some((r: any) => r.signature === seal.signature && r.kind === "call") && ledger.rows.some((r: any) => r.signature === ruleSeal.signature && r.kind === "rule"),
  "scorer verified the JSON against the chain memo": score.json === "verified",
  "scorer labels the replay late (sealed after its own open)": score.seal.late === true && score.rehearsal === true,
};
if (existsSync(`${dir}inputs.json.gz`)) {
  const { snap, sha256 } = readSnapshotGz(readFileSync(`${dir}inputs.json.gz`));
  const { calls } = callFromSnapshot(rule, snap);
  const re = toCallJson(rule, calls.at(-1)!, { builtAt: Date.parse(stored.builtAtUtc) / 1000, cluster: stored.cluster, replay: stored.replay, inputsSha256: sha256, blockId: stored.blockId });
  checks["inputs.json.gz decompresses to the sealed inputsSha256"] = sha256 === stored.inputsSha256;
  checks["the call recomputed from the snapshot alone is byte-identical"] = canonical(re) === file;
}
if (recovery) {
  recovery.finalSignature = seal.signature;
  checks["a run killed after broadcast is recovered: the re-run finalises the SAME signature (no second signing)"] = seal.signature === recovery.pendingSignature && !existsSync(`${dir}seal.pending.json`);
  checks["the desk has exactly one call memo for this block on chain"] = ledger.rows.filter((r: any) => r.kind === "call" && r.blockId === block).length === 1;
}
const pass = Object.values(checks).every(Boolean);
const receipt = {
  cluster, block, ranAtUtc: new Date().toISOString(), verdict: pass ? "PASS" : "FAIL",
  note: cluster === "localnet" ? "solana-test-validator (ephemeral local chain): proves the code path end to end, not a public timestamp" : "public devnet: replayed past weekend, sealed after its open on purpose; never a live result",
  rule: { sha256: rule.sha256, memo: ruleSeal.memo, signature: ruleSeal.signature, explorer: ruleSeal.explorer },
  seal: { signature: seal.signature, memo: seal.memo, bytes: seal.bytes, blockTimeUtc: seal.blockTimeUtc, explorer: seal.explorer },
  score: score.items.map((x: any) => ({ ticker: x.ticker, call: x.nc ? "NC" : x.shat, S: x.S, outcomeHourUtc: x.outcomeHourUtc })),
  checks,
  recovery,
};
const out = cluster === "localnet" ? "data/rehearsal/rehearsal-localnet.json" : `docs/receipts/rehearsal-${cluster}.json`;
mkdirSync("data/rehearsal", { recursive: true });
writeFileSync(out, JSON.stringify(receipt, null, 1) + "\n");
console.log(`\n${Object.entries(checks).map(([k, v]) => `${v ? "PASS" : "FAIL"}  ${k}`).join("\n")}\n\nrehearsal ${cluster} ${block}: ${receipt.verdict} → ${out}`);
if (!pass) process.exit(1);
