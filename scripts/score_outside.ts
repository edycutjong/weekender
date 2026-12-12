// Score the readers' seals ("Seal mine", U1) for one weekend. Run AFTER scripts/score.ts has scored the desk's call: the outcome S per
// ticker and the floor_k come from the desk's own score (same outcome hour, same ladder), so a reader is judged by exactly the desk's yardstick.
// The ledger is read from the chain; only the first valid seal per wallet counts (RULE.md §5/§6). Writes <base>outside.json.
//
//   live:       tsx scripts/score_outside.ts --block 2026-W50 --cluster mainnet
//   rehearsal:  tsx scripts/score_outside.ts --block 2026-W49 --cluster devnet --rehearsal   (a replayed weekend: seals are late by construction, never a result)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Connection, PublicKey } from "@solana/web3.js";
import { loadRule } from "../lib/ruleConstants.ts";
import { weekendsThrough } from "../lib/calendar.ts";
import { deskAddrFor, loadDesk, readLedger, rpcUrl, type Cluster } from "../lib/chain.ts";
import { scoreOutsideSeals, type OutsideRow } from "../lib/outside.ts";
import type { CallJson } from "../lib/canonical.ts";

const args = process.argv.slice(2);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const blockId = opt("--block") ?? (() => { throw new Error("--block is required"); })();
const cluster = (opt("--cluster") ?? "mainnet") as Cluster;
const rehearsal = args.includes("--rehearsal");
const c = loadRule().constants;
// A rehearsal replays a PAST weekend: every seal is after its open by construction, so the open is lifted and the output is labelled.
const w0 = weekendsThrough(blockId).at(-1)!;
const w = rehearsal ? { ...w0, open: Number.MAX_SAFE_INTEGER } : w0;
const base = cluster === "mainnet" ? `data/calls/${blockId}.` : `data/rehearsal/${cluster}-${blockId}/`;
if (!existsSync(`${base}score.json`)) throw new Error(`score the desk's call first: ${base}score.json is missing (scripts/score.ts)`);
const desk = JSON.parse(readFileSync(`${base}score.json`, "utf8"));
if (!desk.items) throw new Error(`the desk's score for ${blockId} has no items (${desk.status}); outcomes are unavailable`);
const call: CallJson | null = desk.json === "verified" && existsSync(`${base}call.json`) ? JSON.parse(readFileSync(`${base}call.json`, "utf8")) : null;
const outcomes = new Map<string, number | null>(desk.items.map((i: any) => [i.ticker, i.S]));
const floors = new Map<string, number | null>(desk.items.map((i: any) => [i.ticker, call?.items.find((x) => x.ticker === i.ticker)?.floorBps ?? null]));

const conn = new Connection(rpcUrl(cluster), "confirmed");
const deskAddr = deskAddrFor(cluster, loadDesk());
const ledger = await readLedger(conn, new PublicKey(deskAddr));
const rows: OutsideRow[] = ledger.map((r) => ({ signature: r.signature, signer: r.signer, slot: r.slot, blockTime: r.blockTime, failed: r.err != null, kind: r.parsed?.kind ?? "none", blockId: null, accepted: false, memo: r.memo }));
const s = scoreOutsideSeals(blockId, rows, deskAddr, w, c.laterInformationMin, outcomes, floors);
const out = { ...s, cluster, rehearsal, scoredAtUtc: new Date().toISOString().replace(/\.\d+Z$/, "Z"), outcomeSource: `${base}score.json (the desk's outcome hour)`, floorsFrom: call ? "verified call JSON" : "unavailable: flat picks unscored" };
writeFileSync(`${base}outside.json`, JSON.stringify(out, null, 1) + "\n");
console.log(`${blockId} ${cluster}: ${s.rows.length} outside memos · ${s.countedSeals} counted from ${s.wallets} wallets · main ${JSON.stringify(s.cohorts.main)} · later ${JSON.stringify(s.cohorts["later-information"])}`);
for (const r of s.rows) console.log(`  ${r.signature.slice(0, 12)}… ${r.signer?.slice(0, 4)}…${r.signer?.slice(-4)} ${r.standing} ${r.cohort} lag ${r.sealLagMin} min · ${r.hits}/${r.scored} right`);
