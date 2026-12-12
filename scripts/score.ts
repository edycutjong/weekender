// Score a sealed call (M1). Reads the call FROM THE CHAIN (memo), never re-derives Ŝ (invariant 6); checks the stored call JSON's sha256 and
// call field against the memo (MISMATCH → score withheld); fetches only the outcome hours; ladder per RULE.md §5; writes <…>score.json.
//
//   live:       tsx scripts/score.ts --block 2026-W50 --cluster mainnet            (after O + 1 h: Mon 14 Dec 16:00 UTC)
//   rehearsal:  tsx scripts/score.ts --block 2026-W49 --cluster devnet --rehearsal  (a replayed past weekend: labelled late-by-construction)
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { Connection } from "@solana/web3.js";
import { loadRule, stitchParams } from "../lib/ruleConstants.ts";
import { loadPools, topup, makeProvider } from "../lib/rawstore.ts";
import { weekendsThrough } from "../lib/calendar.ts";
import { readSnapshotGz } from "../lib/snapshot.ts";
import { parseMemo, type CallJson } from "../lib/canonical.ts";
import { PublicKey } from "@solana/web3.js";
import { loadDesk, memosInTx, readLedger, recordTx, rpcUrl, type Cluster } from "../lib/chain.ts";
import { checkJson, checkSeal, scoreMemo, standings, type Outcome } from "../lib/score.ts";
import { outcomeSide } from "../lib/quality.ts";
import { CoinGecko } from "../lib/cg.ts";
import type { Ticker } from "../lib/tickers.ts";
import type { RawPool } from "../lib/stitch.ts";

const args = process.argv.slice(2);
const flag = (k: string) => args.includes(k);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const blockId = opt("--block") ?? (() => { throw new Error("--block is required"); })();
const cluster = (opt("--cluster") ?? "mainnet") as Cluster;
const rehearsal = flag("--rehearsal");
const iso = (s: number) => new Date(s * 1000).toISOString().replace(".000Z", "Z");
const log = (...a: unknown[]) => console.log(...a);

const rule = loadRule();
const c = rule.constants;
const w = weekendsThrough(blockId).at(-1)!;
const dir = rehearsal || cluster !== "mainnet" ? `data/rehearsal/${cluster}-${blockId}` : "data/calls";
const base = rehearsal || cluster !== "mainnet" ? `${dir}/` : `${dir}/${blockId}.`;
const sealFile = `${base}seal.json`;
const sig = opt("--sig") ?? (existsSync(sealFile) ? JSON.parse(readFileSync(sealFile, "utf8")).signature : null);
if (!sig) throw new Error(`no signature: pass --sig or seal first (${sealFile})`);

// 1. the call, from the chain
const conn = new Connection(rpcUrl(cluster), "confirmed");
const tx = await conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
if (!tx) throw new Error(`transaction ${sig} not found on ${cluster}`);
if (tx.meta?.err) throw new Error(`transaction ${sig} failed on chain: ${JSON.stringify(tx.meta.err)}; never scored`);
recordTx(sig, cluster, tx);
const text = memosInTx(tx).find((m) => m.startsWith("wd1|"));
const memo = parseMemo(text ?? "");
if (memo.kind !== "call") throw new Error(`no parseable wd1 call memo in ${sig}: ${text}`);
if (memo.blockId !== blockId) throw new Error(`memo is for ${memo.blockId}, not ${blockId}`);
// The desk must have signed it, and it must be the desk's FIRST valid seal of this block (later ones are duplicates, never scored).
const desk = loadDesk();
const deskAddr = cluster === "mainnet" ? desk.mainnet : desk.devnet; // localnet rehearsals sign with the devnet desk key
const k0: any = (tx.transaction.message as any).staticAccountKeys?.[0] ?? (tx.transaction.message as any).accountKeys?.[0];
const signer = typeof k0 === "string" ? k0 : k0?.toBase58();
if (signer !== deskAddr) throw new Error(`refusing: ${sig} was signed by ${signer}, not the ${cluster} desk ${deskAddr}`);
const seal = checkSeal(memo, tx.blockTime!, w, c.laterInformationMin);
if (seal.accepted) {
  const rows = (await readLedger(conn, new PublicKey(deskAddr))).map((r) => {
    const p = r.parsed;
    const ok = !!p && p.kind === "call" && p.blockId === blockId && !!r.blockTime && checkSeal(p, r.blockTime, w, c.laterInformationMin).accepted;
    return { signature: r.signature, signer: r.signer, slot: r.slot, blockTime: r.blockTime, failed: r.err != null, kind: p?.kind ?? "none", blockId: p && p.kind === "call" ? p.blockId : null, accepted: ok };
  });
  const st = standings(rows, deskAddr);
  const counted = rows.find((r) => r.blockId === blockId && st.get(r.signature) === "counted");
  if (counted && counted.signature !== sig) {
    throw new Error(`refusing: ${sig} is a DUPLICATE desk seal of ${blockId}; the counted (first valid) seal is ${counted.signature}. Score that one: --sig ${counted.signature}`);
  }
  const dups = rows.filter((r) => r.blockId === blockId && st.get(r.signature) === "duplicate").map((r) => r.signature);
  if (dups.length) log(`NOTE: ${dups.length} later desk seal(s) of ${blockId} listed as duplicates, never scored: ${dups.join(", ")}`);
}
log(`seal ${sig.slice(0, 16)}… blockTime ${iso(tx.blockTime!)} · lag ${seal.sealLagMin} min · cohort ${seal.cohort} · ${seal.accepted ? "accepted" : seal.why}`);
if (!seal.accepted && !rehearsal) {
  writeFileSync(`${base}score.json`, JSON.stringify({ blockId, signature: sig, status: seal.late ? "late" : "malformed", seal }, null, 1) + "\n");
  log("not scored (listed only)"); process.exit(0);
}

// 2. the stored JSON must bind to the memo
const json: CallJson | null = existsSync(`${base}call.json`) ? JSON.parse(readFileSync(`${base}call.json`, "utf8")) : null;
const jc = checkJson(memo, json);
log(`call JSON: ${jc.label}`);
if (jc.label === "MISMATCH") {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${base}score.json`, JSON.stringify({ blockId, signature: sig, status: "withheld", reason: "MISMATCH: the stored call JSON does not hash to the sealed memo", json: jc }, null, 1) + "\n");
  log("MISMATCH: the stored call JSON does not hash to the sealed memo. Score withheld."); process.exit(2);
}
if (memo.ruleHash8 !== rule.hash8) log(`NOTE: the memo was sealed under rule ${memo.ruleHash8}; this checkout is rule ${rule.hash8}`);

// 3. the outcome hours only (step k is read from the stitch truncated at O + (k + 1) h)
const now = Math.floor(Date.now() / 1000);
if (now < w.O + 3600) throw new Error(`refusing: the outcome hour ${iso(w.O)} closes its scoring candle at ${iso(w.O + 3600)}`);
const tickers = memo.items.map((x) => x.ticker) as Ticker[];
const snapPools = existsSync(`${base}inputs.json.gz`) ? readSnapshotGz(readFileSync(`${base}inputs.json.gz`)).snap.pools : null;
if (!flag("--no-fetch")) {
  const cg = new CoinGecko({ rpm: 400 });
  const end = Math.min(now, w.O + (c.outcome.ladderSteps + 1) * 3600);
  const l = await topup(cg, c, tickers, end, Math.ceil((end - w.A) / 3600) + 6);
  log("outcome fetch", l);
}
const raw = new Map(tickers.map((t) => [t, loadPools(t)] as [Ticker, RawPool[]]));
const only = snapPools ? new Map(tickers.map((t) => [t, new Set((snapPools[t] ?? []).map((p) => p.addr))])) : undefined;
const prov = makeProvider(raw, stitchParams(c), only);
const outcomes = new Map<string, Outcome>();
for (const t of tickers) {
  const pA = json?.items.find((x) => x.ticker === t)?.pA ?? null;
  const steps = (k: number) => prov(t, w.O + (k + 1) * 3600);
  const o = outcomeSide(steps, w, c);
  const ready = o.oUsed !== null || now >= w.O + (c.outcome.ladderSteps + 1) * 3600;
  if (!ready) { log(`${t}: ladder not finished (${o.tried.map((x) => x.why).join(",")}); re-run after ${iso(w.O + (c.outcome.ladderSteps + 1) * 3600)}`); process.exit(4); }
  // P(A) from the verified JSON; a chain-only seal reads P(A) from the same stitch, labelled.
  const pAUsed = pA ?? prov(t, w.A).byTs.get(w.A)?.[1] ?? null;
  outcomes.set(t, { S: o.ok && pAUsed ? 1e4 * Math.log(o.pO! / pAUsed) : null, outcomeTs: o.oUsed, substituted: o.substituted, reason: o.ok ? null : o.reason });
}
const items = scoreMemo(memo, outcomes, jc.label === "verified" ? json : null);
const out = {
  blockId, cluster, signature: sig, rehearsal, scoredAtUtc: iso(now), ruleHash8: memo.ruleHash8, json: jc.label, seal, outcomeUtc: iso(w.O),
  pools: snapPools ? "the sealed call's input pools" : "all primary-candidate pools (inputs not snapshotted)", items,
};
mkdirSync(dir, { recursive: true });
writeFileSync(`${base}score.json`, JSON.stringify(out, null, 1) + "\n");
if (cluster !== "localnet") writeFileSync(`docs/receipts/score-${cluster}-${blockId}.json`, JSON.stringify(out, null, 1) + "\n");
for (const it of items) log(`  ${it.ticker.padEnd(6)} Ŝ=${it.nc ? "NC" : it.shat} band=[${it.lo ?? "x"}, ${it.hi ?? "x"}] S=${it.S ?? "unavailable"} at ${it.outcomeHourUtc ?? "—"}${it.outcomeSubstituted ? " (ladder)" : ""} hit=${it.hit} inBand=${it.inBand} |err| model=${it.errModel?.toFixed(1)} B0=${it.errB0?.toFixed(1)} B1=${it.errB1?.toFixed(1)} B2=${it.errB2?.toFixed(1)}`);
log(`\nwritten ${base}score.json${rehearsal ? " (REHEARSAL: a replayed weekend sealed after its own open; never a live result)" : ""}`);
