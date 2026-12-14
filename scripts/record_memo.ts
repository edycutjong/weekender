// Backtest-only branch (specs/production-plan.md): the record commitment memo `wd1rec|<RULE.md sha256>|<data/backtest.json sha256>`.
// Labelled everywhere as a record commitment, NOT a pre-open call. Human signs on mainnet:
//   tsx scripts/record_memo.ts --cluster mainnet --keypair ~/.config/weekender/desk-mainnet.json --confirm-mainnet
// Refuses when RULE.md or data/backtest.json differ from the committed files.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { Connection, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { loadRule } from "../lib/ruleConstants.ts";
import { sha256Hex } from "../lib/canonical.ts";
import { loadDesk, memosInTx, recordTx, rpcUrl, sendMemo, signerFor, type Cluster } from "../lib/chain.ts";

const args = process.argv.slice(2);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const cluster = (opt("--cluster") ?? "devnet") as Cluster;
const bt = opt("--backtest") ?? "data/backtest.json";
if (!existsSync(bt)) throw new Error(`${bt} does not exist yet (P1c writes it)`);
if (execFileSync("git", ["status", "--porcelain", "--", "RULE.md", bt]).toString().trim()) throw new Error("RULE.md or the backtest file has uncommitted changes: commit first");
const rule = loadRule();
const memo = `${rule.constants.memo.recordPrefix}|${rule.sha256}|${sha256Hex(readFileSync(bt))}`;
const kp = signerFor(cluster, { keypairPath: opt("--keypair"), confirmMainnet: args.includes("--confirm-mainnet"), desk: loadDesk() });
const conn = new Connection(rpcUrl(cluster), "confirmed");
const bal = await conn.getBalance(kp.publicKey);
if (bal < 10_000) throw new Error(`desk ${kp.publicKey.toBase58()} has ${bal / LAMPORTS_PER_SOL} SOL on ${cluster}: fund it first`);
const sent = await sendMemo(conn, kp, memo, cluster);
if (!memosInTx(sent.tx).includes(memo)) throw new Error("read-back mismatch");
const chainFile = recordTx(sent.signature, cluster, sent.tx);
mkdirSync("docs/receipts", { recursive: true });
const out = cluster === "localnet" ? "data/rehearsal/localnet-record.json" : `docs/receipts/record-${cluster}.json`;
writeFileSync(out, JSON.stringify({ kind: "record commitment (not a pre-open call)", memo, backtest: bt, signature: sent.signature, blockTimeUtc: sent.blockTime ? new Date(sent.blockTime * 1000).toISOString() : null, explorer: sent.explorer, record: chainFile }, null, 1) + "\n");
console.log(`record commitment sealed on ${cluster}: ${sent.signature}\n${sent.explorer}`);
