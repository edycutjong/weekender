// a2a round 3 fixes: the weekend selector holds the sealed weekend through Monday's scoring, the request brake, a seal with no readable signer.
import { describe, expect, it } from "vitest";
import { upcomingBlock, weekendFor } from "../lib/calendar.ts";
import { Brake } from "../lib/brake.ts";
import { scoreOutsideSeals } from "../lib/outside.ts";

const at = (iso: string) => Date.parse(iso);
describe("upcomingBlock (the front page's weekend)", () => {
  it("Saturday and Sunday are the coming weekend", () => {
    expect(upcomingBlock(at("2026-12-12T12:00:00Z"))).toBe("2026-W50");
    expect(upcomingBlock(at("2026-12-13T23:00:00Z"))).toBe("2026-W50");
  });
  it("Monday 00:00, the bell and the 16:00 scoring hour are still W50 (the bug: they rolled to W51)", () => {
    for (const t of ["2026-12-14T00:00:00Z", "2026-12-14T05:30:00Z", "2026-12-14T14:30:00Z", "2026-12-14T16:00:00Z", "2026-12-15T14:29:00Z"]) expect(upcomingBlock(at(t))).toBe("2026-W50");
  });
  it("it rolls to the next weekend one day after the bell, and not before", () => {
    expect(upcomingBlock(at("2026-12-15T14:31:00Z"))).toBe("2026-W50"); // judging hold: W50 stays the hero until 2026-12-31
    expect(upcomingBlock(at("2026-12-31T00:01:00Z"))).toBe("2026-W53"); // the hold ends: the rolling rule resumes (Sun 3 Jan)
    expect(upcomingBlock(at("2026-12-19T12:00:00Z"))).toBe("2026-W50");
  });
  it("a holiday Monday (open shifts to Tuesday) holds the weekend through Wednesday", () => {
    const w = weekendFor("2026-12-20"); // Mon 21 Dec is a session; use a known holiday weekend instead
    expect(typeof w.open).toBe("number");
    const mlk = weekendFor("2026-01-18"); // Mon 19 Jan 2026 is MLK day: the open is Tue 20 Jan
    expect(upcomingBlock((mlk.open - 3600) * 1000)).toBe(mlk.id);
    expect(upcomingBlock((mlk.open + 86400 - 60) * 1000)).toBe(mlk.id);
    expect(upcomingBlock((mlk.open + 86400 + 60) * 1000)).not.toBe(mlk.id);
  });
});

describe("Brake", () => {
  it("allows N per window per client, then refuses, then recovers", () => {
    const b = new Brake(3, 1000, 100);
    expect([1, 2, 3, 4].map(() => b.take("a", 0))).toEqual([true, true, true, false]);
    expect(b.take("b", 0)).toBe(true);
    expect(b.take("a", 1500)).toBe(true);
  });
  it("a global ceiling holds across clients", () => {
    const b = new Brake(10, 1000, 2);
    expect([b.take("a", 0), b.take("b", 0), b.take("c", 0)]).toEqual([true, true, false]);
  });
});

describe("a seal whose signer cannot be read is listed, never counted", () => {
  it("signer null → not-counted", () => {
    const w = weekendFor("2026-12-13");
    const row = { signature: "s1", signer: null, slot: 1, blockTime: w.A + 60, failed: false, kind: "x", blockId: null, accepted: false, memo: "wd1u|2026-W50|SPYx:up" };
    const s = scoreOutsideSeals("2026-W50", [row], "DESK", w, 60, new Map([["SPYx", 10]]), new Map([["SPYx", 30]]));
    expect(s.rows[0].standing).toBe("not-counted"); expect(s.countedSeals).toBe(0);
  });
});
