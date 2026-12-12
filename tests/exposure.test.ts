// X1 exposure maths on hand-made rows (test-only): dollars = value × (exp(bps/1e4) − 1), band only where the call has one.
import { describe, expect, it } from "vitest";
import { exposure, SOLANA_ADDR } from "../lib/exposure.ts";
import { TICKERS } from "../lib/tickers.ts";

const mint = (t: string) => TICKERS.find((x) => x.ticker === t)!.mint;
const row = (t: string, value: number) => ({ address: mint(t), balance: "10", price_usd: String(value / 10), value_usd: String(value) });

describe("exposure", () => {
  const call = [
    { ticker: "NVDAx", nc: false, shat: -100, lo: -300, hi: 80 },
    { ticker: "TSLAx", nc: true, shat: null, lo: null, hi: null },
    { ticker: "SPYx", nc: false, shat: 40, lo: null, hi: null },
  ];
  const e = exposure([row("NVDAx", 1000), row("TSLAx", 500), row("SPYx", 200), { address: "SomeOtherMint111", balance: "1", value_usd: "9999" }, row("QQQx", 0)], call);
  it("keeps only the six tickers with a positive value", () => { expect(e.holdings.map((h) => h.ticker)).toEqual(["SPYx", "NVDAx", "TSLAx"]); expect(e.totalValueUsd).toBe(1700); });
  it("prices the band with the log-bps conversion", () => {
    const n = e.holdings.find((h) => h.ticker === "NVDAx")!;
    expect(n.call).toBe("call"); expect(n.loUsd).toBeCloseTo(1000 * (Math.exp(-0.03) - 1), 9); expect(n.hiUsd).toBeCloseTo(1000 * (Math.exp(0.008) - 1), 9); expect(n.midUsd).toBeCloseTo(1000 * (Math.exp(-0.01) - 1), 9);
  });
  it("never invents a band: NO CALL and a call without a band carry no dollar band", () => {
    expect(e.holdings.find((h) => h.ticker === "TSLAx")).toMatchObject({ call: "no-call", loUsd: null, midUsd: null });
    expect(e.holdings.find((h) => h.ticker === "SPYx")).toMatchObject({ call: "no-band", loUsd: null });
    expect(e.unbandedTickers.sort()).toEqual(["SPYx", "TSLAx"]); expect(e.bandedValueUsd).toBe(1000);
  });
  it("the total band is the sum of the banded holdings only", () => { expect(e.totalLoUsd).toBeCloseTo(1000 * (Math.exp(-0.03) - 1), 9); });
  it("an empty wallet has no total band", () => { expect(exposure([], call)).toMatchObject({ holdings: [], totalLoUsd: null, totalHiUsd: null }); });
  it("address shape", () => { expect(SOLANA_ADDR.test("Hasda78TSaT9bjiPxDBvP4GpohFpP3TDTaJEcCYK5kyN")).toBe(true); expect(SOLANA_ADDR.test("0xabc")).toBe(false); });
});
