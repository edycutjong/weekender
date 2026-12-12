// K5: the holiday / early-close list matches NYSE's own sources for 2025-06 → 2026-12 (docs/receipts/nyse-calendar.md),
// and F / A / O land where the session clock says on ordinary, holiday and DST weekends.
import { describe, expect, it } from "vitest";
import { EARLY_CLOSES, HOLIDAYS, weekendFor, weekendsBetween, isoWeekId } from "../lib/calendar.ts";

// Transcribed from nyse.com/markets/hours-calendars (2026) and ICE_NYSE_2025_Yearly_Trading_Calendar.pdf (2025, Jun–Dec).
const NYSE_HOLIDAYS = [
  "2025-06-19", "2025-07-04", "2025-09-01", "2025-11-27", "2025-12-25",
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
];
const NYSE_EARLY = ["2025-07-03", "2025-11-28", "2025-12-24", "2026-11-27", "2026-12-24"];
const iso = (s: number) => new Date(s * 1000).toISOString().replace(".000Z", "Z");

describe("K5 NYSE calendar", () => {
  it("holiday list equals the NYSE list (100% match)", () => {
    expect(Object.keys(HOLIDAYS).sort()).toEqual([...NYSE_HOLIDAYS].sort());
  });
  it("early-close list equals the NYSE list (100% match)", () => {
    expect(Object.keys(EARLY_CLOSES).sort()).toEqual([...NYSE_EARLY].sort());
  });
  it("live weekend 13 Dec 2026: F Fri 21:00Z, A Sun 22:00Z, O Mon 15:00Z, 7 dark windows", () => {
    const w = weekendFor("2026-12-13");
    expect(w.id).toBe("2026-W50");
    expect(iso(w.F)).toBe("2026-12-11T21:00:00Z");
    expect(iso(w.A)).toBe("2026-12-13T22:00:00Z");
    expect(iso(w.open)).toBe("2026-12-14T14:30:00Z");
    expect(iso(w.O)).toBe("2026-12-14T15:00:00Z");
    expect(w.windows.length).toBe(7);
    expect(iso(w.windows[0][0])).toBe("2026-12-12T04:00:00Z");
  });
  it("EDT weekend after a Friday holiday (Juneteenth 2026): F is Thursday 20:00Z, O 14:00Z, more windows", () => {
    const w = weekendFor("2026-06-21");
    expect(iso(w.F)).toBe("2026-06-18T20:00:00Z");
    expect(iso(w.O)).toBe("2026-06-22T14:00:00Z");
    expect(w.windows.length).toBe(11);
  });
  it("Good Friday 2026: F is Thursday 2 April close", () => {
    expect(iso(weekendFor("2026-04-05").F)).toBe("2026-04-02T20:00:00Z");
  });
  it("Thanksgiving Friday early close 2026: F 13:00 ET = 18:00Z", () => {
    expect(iso(weekendFor("2026-11-29").F)).toBe("2026-11-27T18:00:00Z");
  });
  it("Monday holiday (MLK 2026): O moves to Tuesday", () => {
    expect(iso(weekendFor("2026-01-18").O)).toBe("2026-01-20T15:00:00Z");
  });
  it("DST switch weekend (8 Mar 2026): F in EST, O in EDT", () => {
    const w = weekendFor("2026-03-08");
    expect(iso(w.F)).toBe("2026-03-06T21:00:00Z");
    expect(iso(w.O)).toBe("2026-03-09T14:00:00Z");
  });
  it("windows never overlap a US session and end exactly at A", () => {
    for (const w of weekendsBetween("2025-07-06", "2026-12-13")) {
      expect(w.windows.at(-1)![1]).toBe(w.A);
      expect(w.windows[0][0]).toBeGreaterThanOrEqual(w.darkStart);
      expect(w.F).toBeLessThan(w.A);
      expect(w.O).toBeGreaterThan(w.A);
    }
  });
  it("ISO week id", () => {
    expect(isoWeekId("2026-01-04")).toBe("2026-W01");
    expect(isoWeekId("2025-12-28")).toBe("2025-W52");
  });
});
