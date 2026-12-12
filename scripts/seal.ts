// The one-shot seal (S1). Computes the block's call with lib/rule.ts from rows ≤ the anchor, checks input stability across two fetches
// ≥ 10 minutes apart, builds the canonical call JSON, and sends ONE memo transaction (fresh blockhash → sign → send → confirm → read back).
//
//   live (human, mainnet):   tsx scripts/seal.ts --block 2026-W50 --cluster mainnet --keypair ~/.config/weekender/desk-mainnet.json --confirm-mainnet
//   rehearsal (agent):       tsx scripts/seal.ts --block 2026-W49 --cluster devnet --replay
//   compute only:            tsx scripts/seal.ts --block 2026-W50 --dry-run        (fetches the inputs; --no-fetch is replay-only: add --replay for a past block)
//
// Mainnet needs --confirm-mainnet AND --keypair, and the key must be the registered desk (desk.json); any other key is refused.
// A replay (a past weekend) never writes to data/calls/: rehearsals go to data/rehearsal/<cluster>-<block>/ and are labelled replay: true.
// One seal per block: refused when seal.json exists, when the desk already has a wd1|<block> memo on chain, or while an earlier run's signed
// transaction (seal.pending.json, written BEFORE broadcast) may still land. A pending that landed is finalised instead of re-signed.
import { mkdirSync, writeFileSync, readFileSync, existsSync, renameSync, unlinkSync } from "node:fs";
import { takeLock } from "../lib/lock.ts";
import { preimageProblem } from "../lib/preimage.ts";
import { Connection, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { loadRule } from "../lib/ruleConstants.ts";
import { loadPools, loadSol, topup } from "../lib/rawstore.ts";
import { callFromSnapshot, toCallJson } from "../lib/callbuild.ts";
import { makeSnapshot, snapshotBytes } from "../lib/snapshot.ts";
import { weekendsThrough } from "../lib/calendar.ts";
import { callSha256, canonical, deskMemo, memoBody, parseMemo } from "../lib/canonical.ts";
import { loadDesk, memosInTx, readLedger, recordTx, resolvePending, rpcUrl, sendMemo, signerFor, type Cluster, type SentMemo, type Signed } from "../lib/chain.ts";
import { CoinGecko } from "../lib/cg.ts";
import type { Ticker } from "../lib/tickers.ts";

const args = process.argv.slice(2);
const flag = (k: string) => args.includes(k);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const blockId = opt("--block") ?? (() => { throw new Error("--block <YYYY-Www> is required"); })();
const cluster = (opt("--cluster") ?? "devnet") as Cluster;
if (!["mainnet", "devnet", "localnet"].includes(cluster)) throw new Error(`unknown cluster ${cluster}`);
const replay = flag("--replay"), dryRun = flag("--dry-run");
// --test-fetch: exercise the live fetch + stability check on a PAST anchor without the time gates; only with --dry-run (never signs).
const testFetch = flag("--test-fetch");
if (testFetch && !dryRun) throw new Error("--test-fetch only runs with --dry-run");
const doFetch = (!replay || testFetch) && !flag("--no-fetch");
const waitMin = Number(opt("--stability-wait-min") ?? 10);
const live = !replay && !testFetch;
// Flag checks first (no clock, no network): a live seal always fetches twice, ≥ 10 minutes apart on mainnet.
if (!Number.isFinite(waitMin) || waitMin < 0) throw new Error(`--stability-wait-min must be a number of minutes, got "${opt("--stability-wait-min")}"`);
if (live && !doFetch) throw new Error("refusing: a live seal always fetches the inputs twice (--no-fetch is for --replay / --dry-run only)");
if (live && cluster === "mainnet" && waitMin < 10) throw new Error("mainnet: the stability check needs ≥ 10 minutes between fetches");
if (replay && cluster === "mainnet") throw new Error("a replay is never sealed on mainnet");
if (flag("--force-new") && cluster === "mainnet") throw new Error("--force-new is refused on mainnet: one seal per block");
const log = (...a: unknown[]) => console.log(...a);
const iso = (s: number) => new Date(s * 1000).toISOString().replace(".000Z", "Z");

const rule = loadRule();
const c = rule.constants;
if (Object.values(c.floor.floorBps).some((v) => v === null)) throw new Error("RULE.md is not frozen (floors missing)");
const weekends = weekendsThrough(blockId);
const w = weekends.at(-1)!;
const now = Math.floor(Date.now() / 1000);
const lastAllowed = w.open - 90 * 60; // Mon 13:00 UTC on 14 Dec: the last allowed seal (production plan)
log(`block ${blockId} · anchor ${iso(w.A)} · open ${iso(w.open)} · outcome hour ${iso(w.O)} · rule ${rule.hash8} · cluster ${cluster}${replay ? " · REPLAY" : ""}`);

// ---- time gates (a live call only) ----
function assertTime(t: number) {
  if (!live) return;
  if (t < w.A) throw new Error(`refusing: the anchor ${iso(w.A)} has not passed (the [A − 1 h, A) candle is not closed)`);
  if (t >= lastAllowed) throw new Error(`refusing: past the last allowed seal ${iso(lastAllowed)} (the bell is ${iso(w.open)})`);
}
assertTime(now);
if (live) {
  if (now > w.A + c.laterInformationMin * 60) log(`NOTE: now is more than ${c.laterInformationMin} min after the anchor: this seal will be scored in the "later information" cohort.`);
}
const forceNew = flag("--force-new");

const dir = replay || cluster !== "mainnet" ? `data/rehearsal/${cluster}-${blockId}` : "data/calls";
const base = replay || cluster !== "mainnet" ? `${dir}/` : `${dir}/${blockId}.`;
const pendingFile = `${base}seal.pending.json`;
const tickers = c.tickers as Ticker[];
const fetchLogs: unknown[] = [];

function finalize(sent: SentMemo, callSha: string, inputsSha: string, fetches: unknown[] = fetchLogs): never {
  const onChain = memosInTx(sent.tx);
  if (!onChain.includes(sent.memo)) throw new Error(`read-back mismatch: the transaction's memo is not the memo sent (${JSON.stringify(onChain)})`);
  // The files on disk must be this memo's pre-images, whatever path led here (fresh send or a recovered pending). lib/preimage.ts, unit-tested.
  const why = preimageProblem({
    memo: sent.memo, blockId, callSha, inputsSha, signer: sent.signer, expectedSigner: kp!.publicKey.toBase58(),
    callBytes: existsSync(`${base}call.json`) ? readFileSync(`${base}call.json`) : null,
    gzBytes: existsSync(`${base}inputs.json.gz`) ? readFileSync(`${base}inputs.json.gz`) : null,
  });
  if (why) throw new Error(`refusing to finalise ${sent.signature}: ${why}. The pending record is kept; nothing was deleted.`);
  const chainFile = recordTx(sent.signature, cluster, sent.tx);
  const seal = {
    blockId, cluster, replay, signature: sent.signature, slot: sent.slot, blockTime: sent.blockTime, blockTimeUtc: sent.blockTime ? iso(sent.blockTime) : null,
    signer: sent.signer, memo: sent.memo, bytes: sent.bytes, callSha256: callSha, inputsSha256: inputsSha, ruleSha256: rule.sha256,
    sealLagMin: sent.blockTime ? Math.round((sent.blockTime - w.A) / 60) : null, beforeOpen: sent.blockTime ? sent.blockTime < w.open : null,
    cohort: sent.blockTime && sent.blockTime > w.A + c.laterInformationMin * 60 ? "later-information" : "main",
    explorer: sent.explorer, chainRecord: chainFile, fetches,
  };
  writeFileSync(`${base}seal.json`, JSON.stringify(seal, null, 1) + "\n");
  if (existsSync(pendingFile)) unlinkSync(pendingFile);
  mkdirSync("docs/receipts", { recursive: true });
  if (cluster !== "localnet") writeFileSync(`docs/receipts/seal-${cluster}-${blockId}.json`, JSON.stringify(seal, null, 1) + "\n");
  log(`\nSEALED on ${cluster}: ${sent.signature}\n  blockTime ${seal.blockTimeUtc} (anchor + ${seal.sealLagMin} min, ${seal.cohort} cohort, before the open: ${seal.beforeOpen})\n  ${sent.explorer}`);
  log(`\nfiles: ${base}call.json · ${base}inputs.json.gz · ${base}seal.json · ${chainFile}`);
  log(`next: git add ${dir} ${chainFile} docs/receipts && git commit -m "Seal ${blockId} on ${cluster}: ${sent.signature.slice(0, 16)}…" && git push`);
  process.exit(0);
}

// ---- one seal run per block at a time (lib/lock.ts): a second terminal cannot pass pre-flight while the first is fetching ----
function lockRun() {
  mkdirSync(dir, { recursive: true });
  const release = takeLock(`${base}seal.lock`, blockId, log);
  process.on("exit", release);
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(sig, () => process.exit(130));
}

// ---- pre-flight BEFORE any fetch: key, balance, one seal per block (file, pending, chain) ----
let conn: Connection | null = null;
let kp: ReturnType<typeof signerFor> | null = null;
if (!dryRun) {
  kp = signerFor(cluster, { keypairPath: opt("--keypair"), confirmMainnet: flag("--confirm-mainnet"), desk: loadDesk() });
  conn = new Connection(rpcUrl(cluster), "confirmed");
  lockRun();
  if (existsSync(`${base}seal.json`) && !forceNew) throw new Error(`${base}seal.json exists: this block is already sealed on ${cluster} (one seal per block)`);
  if (existsSync(pendingFile)) {
    const p: Signed & { callSha256: string; inputsSha256: string; fetches?: unknown[] } = JSON.parse(readFileSync(pendingFile, "utf8"));
    if (p.cluster !== cluster || p.signer !== kp.publicKey.toBase58()) throw new Error(`refusing: ${pendingFile} belongs to ${p.cluster}/${p.signer}, not this run`);
    log(`an earlier run signed ${p.signature.slice(0, 16)}… at ${p.signedAtUtc}: checking the chain (an "expired" verdict needs two reads ≥ 30 s apart) …`);
    const r = await resolvePending(conn, p);
    log(`  → ${r.state}`);
    if (r.state === "landed") { log("it landed: finalising that seal instead of signing again"); finalize(r.sent!, p.callSha256, p.inputsSha256, p.fetches ?? []); }
    if (r.state === "unknown") throw new Error("refusing: that transaction can still land (its blockhash is valid). Wait 2 minutes and run the same command again.");
    const tag = `void-${p.signature.slice(0, 8)}`;
    for (const f of ["call.json", "inputs.json.gz"]) if (existsSync(`${base}${f}`)) renameSync(`${base}${f}`, `${base}${f.replace(".json", `.${tag}.json`)}`);
    renameSync(pendingFile, `${base}seal.${tag}.json`);
    log(`it ${r.state === "failed" ? "failed on chain" : "expired without landing"}: its pending record, call and inputs are kept as *.${tag}.*; a new seal may be signed`);
  }
  const prior = (await readLedger(conn, kp.publicKey, 20)).filter((r) => !r.err && r.parsed?.kind === "call" && r.parsed.blockId === blockId && r.signer === kp!.publicKey.toBase58());
  if (prior.length && !forceNew) throw new Error(`refusing: the desk already sealed ${blockId} on ${cluster}: ${prior.map((r) => r.signature).join(", ")}`);
  const bal = await conn.getBalance(kp.publicKey);
  log(`signer ${kp.publicKey.toBase58()} balance ${bal / LAMPORTS_PER_SOL} SOL on ${cluster} · no earlier seal of ${blockId} on chain`);
  if (bal < 10_000) throw new Error(`refusing: the desk has ${bal} lamports on ${cluster}; fund it first (HUMAN-TODO 6 / 24)`);
}

// ---- inputs: fetch (live) → snapshot → call, twice ----
const cg = doFetch ? new CoinGecko({ rpm: 400 }) : null;
const lastLabel = Math.min(...tickers.flatMap((t) => loadPools(t).map((p) => p.ohlcv.at(-1)?.[0] ?? Infinity)));
const hours = Math.min(1000, Math.ceil((w.A - Math.min(lastLabel, w.A)) / 3600) + 72);

function compute() {
  const raw = new Map(tickers.map((t) => [t, loadPools(t)] as const));
  const snap = makeSnapshot(rule, blockId, w.A, raw, loadSol());
  const bytes = snapshotBytes(snap);
  const t0 = Date.now();
  const { calls } = callFromSnapshot(rule, snap);
  return { snap, bytes, wc: calls.at(-1)!, ms: Date.now() - t0 };
}

if (doFetch) { const l = await topup(cg!, c, tickers, w.A, hours); fetchLogs.push(l); log("fetch #1", l); }
let run = compute();
log(`call computed in ${run.ms} ms from ${Object.values(run.snap.pools).reduce((s, p) => s + p.length, 0)} pools; inputs sha256 ${run.bytes.sha256.slice(0, 16)}…`);
if (doFetch) {
  const ticks = Math.max(1, Math.ceil(waitMin));
  log(`stability check: waiting ${waitMin} min before the second fetch …`);
  for (let k = 0; k < ticks; k++) { await new Promise((r) => setTimeout(r, (waitMin * 60_000) / ticks)); log(`  … ${Math.round(((k + 1) * waitMin) / ticks)} min`); }
  const l = await topup(cg!, c, tickers, w.A, hours); fetchLogs.push(l); log("fetch #2", l);
  const run2 = compute();
  if (run2.bytes.sha256 !== run.bytes.sha256) {
    const diff: string[] = [];
    for (const t of tickers) {
      const a = run.snap.pools[t], b = run2.snap.pools[t];
      for (const p of b) {
        const q = a.find((x) => x.addr === p.addr);
        const ma = new Map(q?.ohlcv.map((k) => [k[0], k.join(",")]) ?? []);
        for (const k of p.ohlcv) if (ma.get(k[0]) !== k.join(",")) diff.push(`${t} ${p.addr.slice(0, 8)} ${iso(k[0])} ${ma.get(k[0]) ?? "new"} → ${k.join(",")}`);
      }
    }
    const sa = new Map(run.snap.sol.map(([t, p]) => [t, p]));
    for (const [t, p] of run2.snap.sol) if (sa.get(t) !== p) diff.push(`SOL ${iso(t)} ${sa.get(t) ?? "new"} → ${p}`);
    if (run2.snap.sol.length !== run.snap.sol.length) diff.push(`SOL points ${run.snap.sol.length} → ${run2.snap.sol.length}`);
    log("REFUSED: an input row ≤ A changed between the two fetches. Re-run the same command (it fetches twice again).\n" + diff.slice(0, 30).join("\n"));
    process.exit(3);
  }
  run = run2;
  log("stability check PASS: every input row ≤ A identical across both fetches");
}

// ---- the call ----
const builtAt = Math.floor(Date.now() / 1000);
const call = toCallJson(rule, run.wc, { builtAt, cluster, replay, inputsSha256: run.bytes.sha256, blockId });
const memo = deskMemo(call, c.memo.callPrefix);
const parsed = parseMemo(memo);
if (parsed.kind !== "call" || parsed.body !== memoBody(call) || parsed.sha256 !== callSha256(call)) throw new Error("memo self-check failed");
log(`\nâ=${call.ahat} ĉ=${call.chat} b̂₂=${call.b2hat} · fit ${call.fitRows} rows / ${call.fitWeekends} weekends · ${call.residuals} residuals`);
for (const it of call.items) log(`  ${it.ticker.padEnd(6)} ${it.status.padEnd(8)} Ŝ=${it.shat ?? "—"} band=[${it.lo ?? "x"}, ${it.hi ?? "x"}] model=${it.model ?? "—"} floor=${it.floorBps} ${it.reason ?? ""}`);
log(`\nmemo (${Buffer.byteLength(memo)} bytes): ${memo}`);
if (dryRun) { log("\n--dry-run: nothing signed, nothing written"); process.exit(0); }

// ---- sign + send (one shot) ----
assertTime(Math.floor(Date.now() / 1000)); // re-checked: the fetches took minutes
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);
for (const f of ["call.json", "inputs.json.gz"]) if (existsSync(`${base}${f}`)) renameSync(`${base}${f}`, `${base}${f.replace(".json", `.unsent-${stamp}.json`)}`); // a run that died before signing: archived, never overwritten
writeFileSync(`${base}call.json`, canonical(call)); // the exact pre-image of the memo's sha256 field
writeFileSync(`${base}inputs.json.gz`, run.bytes.gz);
const callSha = callSha256(call);
// re-asserted immediately before signing (the fetches took minutes): no pending, no seal.json, no desk memo for this block on chain
if (existsSync(pendingFile) || existsSync(`${base}seal.json`)) throw new Error(`refusing: ${existsSync(pendingFile) ? pendingFile : `${base}seal.json`} appeared during this run`);
const late = (await readLedger(conn!, kp!.publicKey, 1)).filter((r) => !r.err && r.parsed?.kind === "call" && r.parsed.blockId === blockId && r.signer === kp!.publicKey.toBase58());
if (late.length && !forceNew) throw new Error(`refusing: a ${blockId} seal appeared on chain during this run: ${late.map((r) => r.signature).join(", ")}`);
// Rehearsal-only: WD_REHEARSAL_CRASH_AFTER_SEND=1 kills this run right after broadcast (before confirm), so scripts/rehearse.ts can prove the re-run
// recovers the same signature from seal.pending.json. Refused on mainnet and on any non-replay run.
const crash = process.env.WD_REHEARSAL_CRASH_AFTER_SEND === "1";
if (crash && (cluster === "mainnet" || !replay)) throw new Error("WD_REHEARSAL_CRASH_AFTER_SEND is for replayed rehearsals only");
const sent = await sendMemo(conn!, kp!, memo, cluster, (s) => writeFileSync(pendingFile, JSON.stringify({ ...s, callSha256: callSha, inputsSha256: call.inputsSha256, fetches: fetchLogs }, null, 1) + "\n"),
  crash ? () => { log("REHEARSAL CRASH: exiting after broadcast, before confirmation (seal.pending.json kept)"); process.exit(75); } : undefined);
finalize(sent, callSha, call.inputsSha256);
