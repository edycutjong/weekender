// Protocol invariant 1: canonical bytes, sha256 recompute, memoBody reproduces the memo's call field; memo parsing (hand-written fixtures).
import { describe, expect, it } from "vitest";
import { canonical, callSha256, deskMemo, memoBody, memoTexts, parseMemo, sha256Hex, wholeBps, type CallJson } from "../lib/canonical.ts";

const item = (ticker: any, shat: number | null, lo: number | null, hi: number | null, extra: any = {}) => ({
  ticker, status: shat === null ? "abstain" : "call", reason: shat === null ? "inside-floor" : null, pF: 100, pA: 101.23456789, rBps: 122.79, rSolBps: -50.04,
  beta: 0.123456789, betaWindows: 91, betaWeekends: 13, sBps: -6.17, restBps: 128.96, sigma: 80.06, model: shat ?? 3.2, shat, lo, hi, floorBps: 41.9, ...extra,
}) as any;

const call: CallJson = {
  v: 1, ruleHash: "7c8c05db6e059ee12a0d1c044f8e6e33a1d668681651add083a35a4e628c5602", blockId: "2026-W50", anchorUtc: "2026-12-13T22:00:00Z",
  openUtc: "2026-12-14T14:30:00Z", outcomeUtc: "2026-12-14T15:00:00Z", builtAtUtc: "2026-12-13T22:20:00Z", builtLagMin: 20, cluster: "devnet", replay: true,
  inputsSha256: "0".repeat(64), ahat: -0.41234567891, chat: 0.0567, b2hat: -0.2, fitRows: 300, fitWeekends: 48, residuals: 270, q10: -1.2345678912, q90: 1.1,
  items: [item("TSLAx", -35.4, -120.5, 50.49), item("NVDAx", null, null, null), item("SPYx", 12.5, null, null)],
};

describe("canonical serialisation", () => {
  it("keys sorted, no whitespace, bps 1 decimal, prices/slopes 8 significant digits, -0 normalised", () => {
    expect(canonical({ v: 1, shat: -35.04, pA: 123.456789123, beta: -0.00001234567891, lo: -0.04 })).toBe('{"beta":-0.000012345679,"lo":0.0,"pA":123.45679,"shat":-35.0,"v":1}');
  });
  it("undeclared numeric keys and non-finite numbers are refused (no silent formatting)", () => {
    expect(() => canonical({ mystery: 1 })).toThrow(/no number kind/);
    expect(() => canonical({ shat: NaN })).toThrow(/non-finite/);
    expect(() => canonical({ v: 1.5 })).toThrow(/integer/);
  });
  it("sha256 recomputes byte for byte and does not depend on key insertion order", () => {
    const rev = (x: any): any => (Array.isArray(x) ? x.map(rev) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).reverse().map((k) => [k, rev(x[k])])) : x);
    const reordered = rev(call);
    expect(Object.keys(reordered)[0]).toBe("items");
    expect(callSha256(reordered)).toBe(callSha256(call));
    expect(callSha256(call)).toBe(sha256Hex(canonical(call)));
    expect(callSha256({ ...call, items: [{ ...call.items[0], shat: -35.5 }, ...call.items.slice(1)] })).not.toBe(callSha256(call));
  });
  it("a change below the canonical precision does not change the hash (0.1 bps, 8 significant digits)", () => {
    expect(callSha256({ ...call, ahat: -0.412345678 })).toBe(callSha256(call));
  });
});

describe("memo (whole bps, half away from zero)", () => {
  it("wholeBps", () => {
    expect([wholeBps(-120.5), wholeBps(120.5), wholeBps(-0.4), wholeBps(50.49)]).toEqual(["-121", "121", "0", "50"]);
  });
  it("memoBody: Ŝ:lo:hi, NC on abstain, x when the band is not available", () => {
    expect(memoBody(call)).toBe("TSLAx:-35:-121:50,NVDAx:NC,SPYx:13:x:x");
  });
  it("deskMemo layout and round trip through parseMemo", () => {
    const m = deskMemo(call);
    expect(m).toBe(`wd1|2026-W50|2026-12-13T22:00Z|7c8c05db|TSLAx:-35:-121:50,NVDAx:NC,SPYx:13:x:x|sha256:${callSha256(call)}`);
    const p = parseMemo(m);
    expect(p.kind).toBe("call");
    if (p.kind !== "call") return;
    expect(p.body).toBe(memoBody(call));
    expect(p.items[0]).toEqual({ ticker: "TSLAx", nc: false, shat: -35, lo: -121, hi: 50 });
    expect(p.items[1].nc).toBe(true);
    expect(p.items[2]).toEqual({ ticker: "SPYx", nc: false, shat: 13, lo: null, hi: null });
    expect(p.sha256).toBe(callSha256(call));
  });
  it("full six-ticker width fits one memo: worst case ≤ 260 bytes", () => {
    const wide = { ...call, items: ["SPYx", "QQQx", "NVDAx", "TSLAx", "AAPLx", "CRCLx"].map((t) => item(t, -9999, -9999, -9999)) };
    expect(Buffer.byteLength(deskMemo(wide))).toBeLessThanOrEqual(260);
  });
  it("malformed memos are classified, never scored", () => {
    for (const bad of ["wd1|2026-W50|x", "wd1|2026-W50|2026-12-13T22:00Z|7c8c05db|TSLAx:abc:1:2|sha256:" + "a".repeat(64), "hello", "wd1rule|xyz", "wd1u|2026-W50|SPYx:sideways"]) {
      expect(parseMemo(bad).kind).toBe("malformed");
    }
  });
  it("rule, record and outside memos parse", () => {
    expect(parseMemo("wd1rule|" + "a".repeat(64))).toEqual({ kind: "rule", ruleSha256: "a".repeat(64) });
    expect(parseMemo(`wd1rec|${"a".repeat(64)}|${"b".repeat(64)}`).kind).toBe("record");
    expect(parseMemo("wd1u|2026-W50|SPYx:up,NVDAx:flat")).toEqual({ kind: "outside", blockId: "2026-W50", items: [{ ticker: "SPYx", dir: "up" }, { ticker: "NVDAx", dir: "flat" }] });
  });
  it("RPC memo field: length-prefixed texts, several joined by '; '", () => {
    expect(memoTexts("[5] hello; [3] abc")).toEqual(["hello", "abc"]);
    expect(memoTexts("[11] wd1rule|a;b")).toEqual(["wd1rule|a;b"]);
    expect(memoTexts(null)).toEqual([]);
  });
});
