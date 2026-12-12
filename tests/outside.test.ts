// Outside seals (U1): the memo a reader signs, the transaction that carries it, and the scorer (RULE.md §5/§6). Hand-made rows, test-only.
import { describe, expect, it } from "vitest";
import { Keypair, PublicKey } from "@solana/web3.js";
import { outsideMemo, scorePick, scoreOutsideSeals, sealTransaction, type OutsideRow } from "../lib/outside.ts";
import { parseMemo } from "../lib/canonical.ts";
import { weekendFor } from "../lib/calendar.ts";

const w = weekendFor("2026-12-13");
const DESK = "Desk111111111111111111111111111111111111111";
const row = (sig: string, signer: string, t: number, memo: string, slot = 1, failed = false): OutsideRow => ({ signature: sig, signer, slot, blockTime: t, failed, kind: "x", blockId: null, accepted: false, memo });

describe("outsideMemo", () => {
  it("is in the desk's ticker order, parses back, and fits one memo", () => {
    const m = outsideMemo("2026-W50", [{ ticker: "TSLAx", dir: "down" }, { ticker: "SPYx", dir: "up" }, { ticker: "NVDAx", dir: "flat" }]);
    expect(m).toBe("wd1u|2026-W50|SPYx:up,NVDAx:flat,TSLAx:down");
    expect(parseMemo(m)).toEqual({ kind: "outside", blockId: "2026-W50", items: [{ ticker: "SPYx", dir: "up" }, { ticker: "NVDAx", dir: "flat" }, { ticker: "TSLAx", dir: "down" }] });
    expect(Buffer.byteLength(outsideMemo("2026-W50", ["SPYx", "QQQx", "NVDAx", "TSLAx", "AAPLx", "CRCLx"].map((t) => ({ ticker: t, dir: "down" as const }))))).toBeLessThan(80);
  });
  it("refuses an empty pick list, a repeated ticker, an unknown ticker and a bad direction", () => {
    expect(() => outsideMemo("2026-W50", [])).toThrow();
    expect(() => outsideMemo("2026-W50", [{ ticker: "SPYx", dir: "up" }, { ticker: "SPYx", dir: "down" }])).toThrow();
    expect(() => outsideMemo("2026-W50", [{ ticker: "BTC", dir: "up" }])).toThrow();
    expect(() => outsideMemo("2026-W50", [{ ticker: "SPYx", dir: "sideways" as any }])).toThrow();
  });
});

describe("sealTransaction", () => {
  it("is one tag transfer to the desk + one Memo instruction signed by the reader, fee payer = reader", () => {
    const payer = Keypair.generate().publicKey, desk = Keypair.generate().publicKey;
    const m = outsideMemo("2026-W50", [{ ticker: "SPYx", dir: "up" }]);
    const tx = sealTransaction(payer, desk, m, 1000, "11111111111111111111111111111111", 1);
    expect(tx.feePayer!.equals(payer)).toBe(true);
    expect(tx.instructions).toHaveLength(2);
    const [xfer, memo] = tx.instructions;
    expect(xfer.programId.toBase58()).toBe("11111111111111111111111111111111");
    expect(xfer.keys[1].pubkey.equals(desk)).toBe(true);
    expect(memo.programId.toBase58()).toBe("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
    expect(memo.data.toString("utf8")).toBe(m);
    expect(memo.keys[0].pubkey.equals(payer) && memo.keys[0].isSigner).toBe(true);
  });
});

describe("scorePick (RULE.md §5)", () => {
  it("up/down by sign, flat inside the floor, no outcome → null, S = 0 is a miss for up and down", () => {
    expect(scorePick("up", 12, 30)).toBe(true); expect(scorePick("up", -1, 30)).toBe(false);
    expect(scorePick("down", -12, 30)).toBe(true); expect(scorePick("down", 0, 30)).toBe(false); expect(scorePick("up", 0, 30)).toBe(false);
    expect(scorePick("flat", 29.9, 30)).toBe(true); expect(scorePick("flat", 30, 30)).toBe(false); expect(scorePick("flat", -45, 30)).toBe(false);
    expect(scorePick("up", null, 30)).toBeNull(); expect(scorePick("flat", 5, null)).toBeNull();
  });
});

describe("scoreOutsideSeals: counted / duplicate / late / cohort", () => {
  const out = new Map([["SPYx", 40], ["NVDAx", -10], ["TSLAx", -80]]), fl = new Map([["SPYx", 30], ["NVDAx", 30], ["TSLAx", 30]]);
  const memo = "wd1u|2026-W50|SPYx:up,NVDAx:flat,TSLAx:up";
  const rows = [
    row("a1", "alice", w.A + 600, memo, 10),
    row("a2", "alice", w.A + 900, "wd1u|2026-W50|SPYx:down", 11),            // alice's second seal: duplicate
    row("b1", "bob", w.A + 61 * 60, "wd1u|2026-W50|TSLAx:down", 12),         // later-information cohort
    row("c1", "carol", w.open, memo, 13),                                      // late
    row("d1", "dave", w.A + 60, memo, 14, true),                               // failed tx
    row("e1", DESK, w.A + 60, memo, 15),                                       // the desk is never a reader
    row("f1", "frank", w.A + 60, "wd1u|2026-W49|SPYx:up", 16),                 // another weekend
    row("g1", "gina", w.A + 60, "wd1u|2026-W50|SPYx:sideways", 17),            // malformed
  ];
  const s = scoreOutsideSeals("2026-W50", rows, DESK, w, 60, out, fl);
  it("counts the first valid seal per wallet and lists the rest unscored", () => {
    const by = Object.fromEntries(s.rows.map((r) => [r.signature, r]));
    expect(by.a1.standing).toBe("counted"); expect(by.a2.standing).toBe("duplicate"); expect(by.a2.scored).toBe(0);
    expect(by.c1.standing).toBe("not-counted"); expect(by.d1.standing).toBe("not-counted"); expect(by.e1.standing).toBe("not-counted");
    expect(by.f1).toBeUndefined(); expect(by.g1).toBeUndefined(); // malformed: the ledger lists it, this scorer does not
  });
  it("scores picks against the desk's outcomes and floors", () => {
    const a = s.rows.find((r) => r.signature === "a1")!;
    expect(a.picks.map((p) => p.hit)).toEqual([true, true, false]); expect(a.hits).toBe(2); expect(a.scored).toBe(3);
  });
  it("splits the main and later-information cohorts and counts distinct wallets", () => {
    expect(s.cohorts.main).toEqual({ wallets: 1, picks: 3, hits: 2 });
    expect(s.cohorts["later-information"]).toEqual({ wallets: 1, picks: 1, hits: 1 });
    expect(s.wallets).toBe(2); expect(s.countedSeals).toBe(2);
  });
});
