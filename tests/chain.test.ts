// The double-seal guards with a mocked Connection (test-only fakes, no network): the signature is persisted BEFORE broadcast, and a pending
// signature is settled conservatively (a landed seal is never voided by a lagging RPC).
import { describe, expect, it } from "vitest";
import { Keypair, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { resolvePending, sendMemo, MEMO_V2, type Signed } from "../lib/chain.ts";

const kp = Keypair.generate();
const fakeTx = (memo: string) => ({
  slot: 42, blockTime: 1_800_000_000, meta: { err: null },
  transaction: { message: { staticAccountKeys: [kp.publicKey, MEMO_V2], compiledInstructions: [{ programIdIndex: 1, data: Buffer.from(memo, "utf8") }] } },
});

function fakeConn(o: { statuses?: any[]; heights?: number[]; sendThrows?: boolean; order?: string[] } = {}) {
  const statuses = [...(o.statuses ?? [])], heights = [...(o.heights ?? [])];
  let memo = "";
  return {
    getLatestBlockhash: async () => ({ blockhash: bs58.encode(Buffer.alloc(32, 7)), lastValidBlockHeight: 1000 }),
    sendRawTransaction: async (raw: Buffer) => {
      o.order?.push("sent");
      if (o.sendThrows) throw new Error("network down");
      const tx = Transaction.from(raw);
      memo = Buffer.from(tx.instructions[0].data).toString("utf8");
      return bs58.encode(tx.signature!);
    },
    confirmTransaction: async () => ({ value: { err: null } }),
    getTransaction: async () => fakeTx(memo || "wd1rule|" + "a".repeat(64)),
    getSignatureStatuses: async () => ({ value: [statuses.length ? statuses.shift() : null] }),
    getBlockHeight: async () => (heights.length > 1 ? heights.shift()! : heights[0] ?? 0),
  } as any;
}
const pending: Signed = { signature: bs58.encode(Buffer.alloc(64, 9)), blockhash: "x", lastValidBlockHeight: 1000, memo: "wd1rule|" + "a".repeat(64), signer: kp.publicKey.toBase58(), cluster: "localnet", signedAtUtc: "" };
const fast = { recheckMs: 0 };

describe("sendMemo: the signature exists on disk before anything is broadcast", () => {
  it("onSigned runs before sendRawTransaction and carries the signature that lands", async () => {
    const order: string[] = [];
    let saved = "";
    const sent = await sendMemo(fakeConn({ order }), kp, "wd1rule|" + "b".repeat(64), "localnet", (s) => { order.push("signed"); saved = s.signature; });
    expect(order).toEqual(["signed", "sent"]);
    expect(sent.signature).toBe(saved);
  });
  it("a send that throws still leaves the signature with the caller (the pending record)", async () => {
    let saved = "";
    await expect(sendMemo(fakeConn({ sendThrows: true }), kp, "wd1rule|" + "c".repeat(64), "localnet", (s) => { saved = s.signature; })).rejects.toThrow(/network down/);
    expect(saved).toMatch(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/);
  });
});

describe("resolvePending (conservative)", () => {
  it("confirmed → landed (finalise, never re-sign)", async () => {
    expect((await resolvePending(fakeConn({ statuses: [{ err: null, confirmationStatus: "confirmed" }] }), pending, fast)).state).toBe("landed");
  });
  it("landed with an error → failed", async () => {
    expect((await resolvePending(fakeConn({ statuses: [{ err: { InstructionError: [0, "x"] }, confirmationStatus: "confirmed" }] }), pending, fast)).state).toBe("failed");
  });
  it("not seen while the blockhash (plus a 150-block margin) is still valid → unknown", async () => {
    expect((await resolvePending(fakeConn({ heights: [1100] }), pending, fast)).state).toBe("unknown");
  });
  it("seen but only 'processed' → unknown", async () => {
    expect((await resolvePending(fakeConn({ statuses: [{ err: null, confirmationStatus: "processed" }], heights: [5000] }), pending, fast)).state).toBe("unknown");
  });
  it("a lagging RPC: null on the first read, confirmed on the second → landed, not expired", async () => {
    expect((await resolvePending(fakeConn({ statuses: [null, { err: null, confirmationStatus: "finalized" }], heights: [5000] }), pending, fast)).state).toBe("landed");
  });
  it("null on two reads and the height well past lastValidBlockHeight + 150 → expired", async () => {
    expect((await resolvePending(fakeConn({ statuses: [null, null], heights: [5000] }), pending, fast)).state).toBe("expired");
  });
});
