// Rehearse "Seal mine" on devnet: a throwaway READER key (devnet only, ~/.config/weekender/reader-devnet.json, never in the repo) signs the exact
// transaction the web page builds (lib/outside.ts), the desk's address lists it, scripts/score_outside.ts scores it. The reader is funded by us
// (devnet, ~0.002 SOL) and the result is labelled a rehearsal: it proves the code path, never an outside user.
//   tsx scripts/rehearse_outside.ts --block 2026-W49 --picks SPYx:up,NVDAx:flat,TSLAx:down
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { KEYDIR, loadDesk, memosInTx, readKeypair, readLedger, rpcUrl } from "../lib/chain.ts";
import { loadRule } from "../lib/ruleConstants.ts";
import { outsideMemo, sealTransaction, type Dir } from "../lib/outside.ts";

const args = process.argv.slice(2);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const block = opt("--block") ?? "2026-W49";
const picks = (opt("--picks") ?? "SPYx:up,NVDAx:flat,TSLAx:down").split(",").map((x) => { const [ticker, dir] = x.split(":"); return { ticker, dir: dir as Dir }; });
const conn = new Connection(rpcUrl("devnet"), "confirmed");
const deskDevnet = new PublicKey(loadDesk().devnet);
const keyPath = join(KEYDIR, "reader-devnet.json");
mkdirSync(KEYDIR, { recursive: true });
try { writeFileSync(keyPath, JSON.stringify([...Keypair.generate().secretKey]), { mode: 0o600, flag: "wx" }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
const reader = readKeypair(keyPath);
console.log("reader (devnet throwaway):", reader.publicKey.toBase58());
if ((await conn.getBalance(reader.publicKey)) < 200_000) {
  const desk = readKeypair(join(KEYDIR, "desk-devnet.json"));
  if (desk.publicKey.toBase58() !== deskDevnet.toBase58()) throw new Error("desk-devnet.json does not match desk.json");
  const f = await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: desk.publicKey, toPubkey: reader.publicKey, lamports: 2_000_000 })), [desk]);
  console.log("funded the reader 0.002 devnet SOL from the devnet desk:", f);
}
const memo = outsideMemo(block, picks, loadRule().constants.memo.outsidePrefix);
const lamports = loadRule().constants.tag.fallbackLamports;
const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
const tx = sealTransaction(reader.publicKey, deskDevnet, memo, lamports, blockhash, lastValidBlockHeight);
const sig = await sendAndConfirmTransaction(conn, tx, [reader], { commitment: "confirmed" });
const got = await conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
const listed = (await conn.getSignaturesForAddress(deskDevnet, { limit: 20 }, "confirmed")).some((s) => s.signature === sig);
const rows = await readLedger(conn, deskDevnet, 1);
const row = rows.find((r) => r.signature === sig);
const out = { rehearsal: true, block, memo, tagLamports: lamports, signature: sig, reader: reader.publicKey.toBase58(), listedOnDeskAddress: listed, memoReadBack: memosInTx(got).find((m) => m === memo) === memo, ledgerKind: row?.parsed?.kind, ledgerSigner: row?.signer, explorer: `https://explorer.solana.com/tx/${sig}?cluster=devnet` };
console.log(out);
mkdirSync("docs/receipts", { recursive: true });
writeFileSync(`docs/receipts/seal-mine-devnet-${block}.json`, JSON.stringify(out, null, 1) + "\n");
void homedir; void readFileSync;
