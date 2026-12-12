import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { base58Decode, memoBodyOf, memoFromTx, sha256HexOf } from "../web/verify-core.ts";
import { memoBody, memoTexts } from "../lib/canonical.ts";
import bs58 from "bs58";

describe("browser verifier core", () => {
  it("base58Decode equals bs58", () => {
    for (const s of ["1", "11", "2mDCpagUQkEmqaiPCdwGTyKzefBfspNtnes5Qebf1J1jc6RZF5Hrve3oY8s6kejBWAZSBexgH8TShC8fdfjeSAxHpzQMM84r9pu", "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"])
      expect([...base58Decode(s)]).toEqual([...bs58.decode(s)]);
  });
  it("memoFromTx reads every recorded devnet desk transaction, equal to the RPC log's memo", () => {
    const files = readdirSync("data/chain").filter((f) => f.startsWith("devnet-") && f.endsWith(".json"));
    expect(files.length).toBeGreaterThanOrEqual(4);
    for (const f of files) {
      const tx = JSON.parse(readFileSync(`data/chain/${f}`, "utf8"));
      const memos = memoFromTx(tx);
      expect(memos.length).toBeGreaterThan(0);
      const logged = (tx.meta.logMessages as string[]).filter((l) => l.startsWith("Program log: Memo (len")).map((l) => JSON.parse(l.slice(l.indexOf("): ") + 3)));
      expect(memos).toEqual(logged);
    }
  });
  it("memoBodyOf equals lib memoBody on the sealed W49 rehearsal call and on edge values", () => {
    const call = JSON.parse(readFileSync("data/rehearsal/devnet-2026-W49/call.json", "utf8"));
    expect(memoBodyOf(call)).toBe(memoBody(call));
    const edge = { items: [
      { ticker: "A", shat: -0.4, lo: -0.5, hi: 0.5 }, { ticker: "B", shat: 12.5, lo: null, hi: 1e3 }, { ticker: "C", shat: null, lo: null, hi: null }, { ticker: "D", shat: -12.5, lo: -99.5, hi: 0 },
    ] };
    expect(memoBodyOf(edge)).toBe(memoBody(edge as any));
  });
  it("sha256HexOf (WebCrypto) equals node's sha256 on the call bytes", async () => {
    const bytes = readFileSync("data/rehearsal/devnet-2026-W49/call.json");
    expect(await sha256HexOf(new Uint8Array(bytes))).toBe(createHash("sha256").update(bytes).digest("hex"));
    const seal = JSON.parse(readFileSync("data/rehearsal/devnet-2026-W49/seal.json", "utf8"));
    expect(await sha256HexOf(new Uint8Array(bytes))).toBe(seal.callSha256);
    expect(memoTexts(`[163] ${seal.memo}`)).toEqual([seal.memo]);
  });
});
