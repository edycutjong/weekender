// Seal the frozen rule's hash on chain: memo `wd1rule|<sha256 of RULE.md>` from the desk.
//   agent:  tsx scripts/rule_memo.ts --cluster devnet
//   human:  tsx scripts/rule_memo.ts --cluster mainnet --keypair ~/.config/weekender/desk-mainnet.json --confirm-mainnet
// Refuses when RULE.md differs from the committed file (the hash must be of what git holds) or is not frozen.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { Connection, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { loadRule } from "../lib/ruleConstants.ts";
import { loadDesk, memosInTx, recordTx, rpcUrl, sendMemo, signerFor, type Cluster } from "../lib/chain.ts";

const args = process.argv.slice(2);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const cluster = (opt("--cluster") ?? "devnet") as Cluster;
const rule = loadRule();
if (Object.values(rule.constants.floor.floorBps).some((v) => v === null)) throw new Error("RULE.md is not frozen");
if (execSync("git status --porcelain RULE.md").toString().trim()) throw new Error("RULE.md has uncommitted changes: commit it first");
const commit = execSync("git log --diff-filter=A --format=%H -- RULE.md").toString().trim().split("\n").at(-1)!;
const memo = `${rule.constants.memo.rulePrefix}|${rule.sha256}`;
const kp = signerFor(cluster, { keypairPath: opt("--keypair"), confirmMainnet: args.includes("--confirm-mainnet"), desk: loadDesk() });
const conn = new Connection(rpcUrl(cluster), "confirmed");
const bal = await conn.getBalance(kp.publicKey);
if (bal < 10_000) throw new Error(`desk ${kp.publicKey.toBase58()} has ${bal / LAMPORTS_PER_SOL} SOL on ${cluster}: fund it first`);
const sent = await sendMemo(conn, kp, memo, cluster);
if (!memosInTx(sent.tx).includes(memo)) throw new Error("read-back mismatch");
const chainFile = recordTx(sent.signature, cluster, sent.tx);
// A localnet seal is a rehearsal on an ephemeral local validator: it proves the code path, never the time. It stays out of the receipt.
const receiptFile = cluster === "localnet" ? "data/rehearsal/localnet-rule.json" : "docs/receipts/rule-freeze.json";
mkdirSync("data/rehearsal", { recursive: true });
const receipt = cluster === "localnet" ? { rule: "RULE.md", sha256: rule.sha256, note: "localnet rehearsal (solana-test-validator, ephemeral): not a timestamp proof" } as any : JSON.parse(readFileSync(receiptFile, "utf8"));
receipt.firstCommit = commit;
receipt.firstCommitTime = execSync(`git show -s --format=%cI ${commit}`).toString().trim();
receipt.chain = { ...(receipt.chain ?? {}), [cluster]: { memo, signature: sent.signature, slot: sent.slot, blockTimeUtc: sent.blockTime ? new Date(sent.blockTime * 1000).toISOString() : null, signer: sent.signer, explorer: sent.explorer, record: chainFile } };
writeFileSync(receiptFile, JSON.stringify(receipt, null, 1) + "\n");
console.log(`rule ${rule.hash8} sealed on ${cluster}: ${sent.signature}\n${sent.explorer}\nRULE.md first committed in ${commit} at ${receipt.firstCommitTime}`);
