// K4 devnet rehearsal of the seal path (devnet only; keys live in ~/.config/weekender/, never in this repo):
//  1. the Memo v2 program id is verified with getAccountInfo
//  2. the desk sends a full-width call-shaped memo (marked REHEARSAL, dummy values, rule hash 00000000) and the byte size is printed
//  3. a second "visitor" wallet sends an outside-seal memo + a 0-lamport tag transfer to the desk (1,000 lamports if 0 is not listed)
//  4. getSignaturesForAddress(desk) must list both, and its `memo` field must carry the FULL desk memo text
// Raw getTransaction JSON is saved to data/chain/devnet-<sig>.json; the receipt to docs/receipts/devnet-k4.json.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, sendAndConfirmTransaction, LAMPORTS_PER_SOL,
} from "@solana/web3.js";

const RPC = process.env.SOLANA_RPC_URL?.includes("devnet") ? process.env.SOLANA_RPC_URL : "https://api.devnet.solana.com";
const MEMO_V2 = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const KEYDIR = join(homedir(), ".config", "weekender");
const conn = new Connection(RPC, "confirmed");
const loadKp = (f: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(join(KEYDIR, f), "utf8"))));
mkdirSync("data/chain", { recursive: true });
mkdirSync("docs/receipts", { recursive: true });

const desk = loadKp("desk-devnet.json");
const visitorFile = join(KEYDIR, "visitor-devnet.json");
try { writeFileSync(visitorFile, JSON.stringify([...Keypair.generate().secretKey]), { mode: 0o600, flag: "wx" }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
const visitor = loadKp("visitor-devnet.json");
const out: any = { ranAt: new Date().toISOString(), cluster: "devnet", rpc: RPC.replace(/api-key=[^&]+/, "api-key=***"), desk: desk.publicKey.toBase58(), visitor: visitor.publicKey.toBase58() };

// 1. Memo program id
const acct = await conn.getAccountInfo(MEMO_V2);
out.memoProgram = { id: MEMO_V2.toBase58(), exists: !!acct, executable: acct?.executable ?? false, owner: acct?.owner.toBase58() ?? null };
if (!acct?.executable) throw new Error("Memo v2 program not found/executable on devnet");

const bal = await conn.getBalance(desk.publicKey);
out.deskBalanceSol = bal / LAMPORTS_PER_SOL;
if (bal < 0.02 * LAMPORTS_PER_SOL) throw new Error(`desk underfunded on devnet: ${bal} lamports`);

const memoIx = (signer: PublicKey, text: string) => new TransactionInstruction({ programId: MEMO_V2, keys: [{ pubkey: signer, isSigner: true, isWritable: false }], data: Buffer.from(text, "utf8") });

// 2. Desk rehearsal seal: full width (six tickers, three 4-character whole-bps fields each), clearly marked REHEARSAL.
const rehearsalJson = JSON.stringify({ rehearsal: true, purpose: "K4 devnet byte-size and read-back test; not a call", at: out.ranAt });
const sha = createHash("sha256").update(rehearsalJson).digest("hex");
const items = ["SPYx", "QQQx", "NVDAx", "TSLAx", "AAPLx", "CRCLx"].map((t) => `${t}:-999:-999:-999`).join(",");
const deskMemo = `wd1|2026-W50-REHEARSAL|2026-12-13T22:00Z|00000000|${items}|sha256:${sha}`;
out.deskMemo = { text: deskMemo, bytes: Buffer.byteLength(deskMemo, "utf8"), preimage: rehearsalJson };
const sig1 = await sendAndConfirmTransaction(conn, new Transaction().add(memoIx(desk.publicKey, deskMemo)), [desk]);
out.deskSeal = { signature: sig1, explorer: `https://explorer.solana.com/tx/${sig1}?cluster=devnet` };

// 3. Visitor: fund from the desk, then memo + 0-lamport tag transfer to the desk
const vb = await conn.getBalance(visitor.publicKey);
if (vb < 0.005 * LAMPORTS_PER_SOL) {
  await sendAndConfirmTransaction(conn, new Transaction().add(SystemProgram.transfer({ fromPubkey: desk.publicKey, toPubkey: visitor.publicKey, lamports: 0.01 * LAMPORTS_PER_SOL })), [desk]);
}
const visitorMemo = "wd1u|2026-W50-REHEARSAL|SPYx:up,NVDAx:down,TSLAx:flat";
async function outsideSeal(lamports: number) {
  const tx = new Transaction().add(memoIx(visitor.publicKey, visitorMemo)).add(SystemProgram.transfer({ fromPubkey: visitor.publicKey, toPubkey: desk.publicKey, lamports }));
  return sendAndConfirmTransaction(conn, tx, [visitor]);
}
const sig0 = await outsideSeal(0);
await new Promise((r) => setTimeout(r, 4000));
let sigs = await conn.getSignaturesForAddress(desk.publicKey, { limit: 50 });
const listed0 = sigs.some((s) => s.signature === sig0);
out.tag0 = { signature: sig0, lamports: 0, listedByGetSignaturesForAddress: listed0, explorer: `https://explorer.solana.com/tx/${sig0}?cluster=devnet` };
if (!listed0) {
  const sig1k = await outsideSeal(1000);
  await new Promise((r) => setTimeout(r, 4000));
  sigs = await conn.getSignaturesForAddress(desk.publicKey, { limit: 50 });
  out.tag1000 = { signature: sig1k, lamports: 1000, listedByGetSignaturesForAddress: sigs.some((s) => s.signature === sig1k), explorer: `https://explorer.solana.com/tx/${sig1k}?cluster=devnet` };
}

// 4. Read-back: the memo field of getSignaturesForAddress must contain the full desk memo
const deskRow = sigs.find((s) => s.signature === sig1);
const memoField = deskRow?.memo ?? null;
out.readBack = {
  listed: !!deskRow, memoField, fullText: !!memoField && memoField.includes(deskMemo), err: deskRow?.err ?? null, blockTime: deskRow?.blockTime ?? null,
  visitorMemoField: sigs.find((s) => s.signature === sig0)?.memo ?? null,
};
for (const s of [sig1, sig0, out.tag1000?.signature].filter(Boolean)) {
  const tx = await conn.getTransaction(s, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
  writeFileSync(`data/chain/devnet-${s}.json`, JSON.stringify(tx, null, 1));
}
out.verdict = out.memoProgram.executable && out.readBack.fullText && (listed0 || out.tag1000?.listedByGetSignaturesForAddress) ? "PASS" : "FAIL";
writeFileSync("docs/receipts/devnet-k4.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
