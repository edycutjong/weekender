import { describe, expect, it } from "vitest";
import { featured } from "../lib/featured.ts";

const order = ["SPYx", "QQQx", "NVDAx"];
describe("featured (jump chips chosen by rule)", () => {
  it("picks argmax |s| and argmax |S - deployed|, sign kept", () => {
    const f = featured([
      { block: "2026-W01", i: 1, ticker: "SPYx", sBps: 10, S: 5, deployed: 0 },
      { block: "2026-W02", i: 2, ticker: "QQQx", sBps: -40, S: -300, deployed: -20 },
      { block: "2026-W03", i: 3, ticker: "NVDAx", sBps: 39, S: 100, deployed: 0 },
    ], order);
    expect(f.largestSol).toEqual({ block: "2026-W02", ticker: "QQQx", value: -40 });
    expect(f.largestError).toEqual({ block: "2026-W02", ticker: "QQQx", value: -280 });
  });
  it("breaks ties to the earlier weekend, then ticker order", () => {
    const f = featured([
      { block: "2026-W05", i: 5, ticker: "SPYx", sBps: 50, S: 0, deployed: 0 },
      { block: "2026-W04", i: 4, ticker: "NVDAx", sBps: -50, S: 0, deployed: 0 },
      { block: "2026-W04", i: 4, ticker: "QQQx", sBps: 50, S: 0, deployed: 0 },
    ], order);
    expect(f.largestSol).toEqual({ block: "2026-W04", ticker: "QQQx", value: 50 });
  });
  it("is null on no rows", () => expect(featured([], order).largestSol).toBeNull());
});
