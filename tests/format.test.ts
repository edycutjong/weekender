import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { decomposition } from "../web/format.ts";

describe("display decomposition adds on screen", () => {
  it("R = s + rest in whole bps for every evaluated ticker-weekend", () => {
    const web = JSON.parse(readFileSync("data/web/weekends.json", "utf8"));
    let n = 0;
    for (const w of web.weekends) for (const it of Object.values<any>(w.items)) {
      const d = decomposition(it.rBps, it.sBps);
      expect(d.s + d.rest).toBe(d.R);
      expect(Math.abs(d.rest - it.restBps)).toBeLessThanOrEqual(1.05);
      n++;
    }
    expect(n).toBe(294);
  });
});
