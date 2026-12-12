// Protocol invariants 2 and 6 with hand-made (test-only) memos: one definition of late, one information cutoff, hash refusal,
// and the score read from the memo (never re-derived). Synthetic transaction records, test-only.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { checkJson, checkSeal, scoreMemo } from "../lib/score.ts";
import { deskMemo, parseMemo, type CallJson } from "../lib/canonical.ts";
import { weekendFor } from "../lib/calendar.ts";

const w = weekendFor("2026-12-13");
const it0 = (ticker: any, shat: number | null, lo: number | null, hi: number | null, rBps = 100) => ({
  ticker, status: shat === null ? "abstain" : "call", reason: null, pF: 100, pA: 101, rBps, rSolBps: 50, beta: 0.5, betaWindows: 90, betaWeekends: 13,
  sBps: 25, restBps: 75, sigma: 60, model: shat ?? 5, shat, lo, hi, floorBps: 30,
}) as any;
const json: CallJson = {
  v: 1, ruleHash: "f".repeat(64), blockId: "2026-W50", anchorUtc: "2026-12-13T22:00:00Z", openUtc: "2026-12-14T14:30:00Z", outcomeUtc: "2026-12-14T15:00:00Z",
  builtAtUtc: "2026-12-13T22:20:00Z", builtLagMin: 20, cluster: "devnet", replay: false, inputsSha256: "0".repeat(64), ahat: -0.4, chat: -0.1, b2hat: -0.3,
  fitRows: 300, fitWeekends: 48, residuals: 270, q10: -1.2, q90: 1.1, items: [it0("SPYx", -40, -110, 30), it0("NVDAx", null, null, null)],
};
const memo = parseMemo(deskMemo(json)) as Extract<ReturnType<typeof parseMemo>, { kind: "call" }>;

describe("checkSeal: late, cohorts (invariant 2)", () => {
  it("before the open and within A + 60 min: main cohort, accepted", () => {
    expect(checkSeal(memo, w.A + 20 * 60, w, 60)).toMatchObject({ accepted: true, cohort: "main", sealLagMin: 20 });
  });
  it("A + 61 min: still accepted, later-information cohort (the desk's own seal included)", () => {
    expect(checkSeal(memo, w.A + 61 * 60, w, 60)).toMatchObject({ accepted: true, cohort: "later-information" });
  });
  it("blockTime = open exactly is late: listed, never scored", () => {
    expect(checkSeal(memo, w.open, w, 60)).toMatchObject({ accepted: false, late: true });
    expect(checkSeal(memo, w.open - 1, w, 60).accepted).toBe(true);
  });
  it("a malformed memo is rejected as malformed", () => {
    expect(checkSeal(parseMemo("wd1|junk"), w.A, w, 60)).toMatchObject({ accepted: false, malformed: true });
  });
});

describe("checkJson: hash refusal (score.refuses_on_hash_mismatch)", () => {
  it("the stored JSON verifies against its own memo", () => {
    expect(checkJson(memo, json).label).toBe("verified");
  });
  it("an edited JSON is a MISMATCH (score withheld)", () => {
    const edited = { ...json, items: [{ ...json.items[0], shat: -41 }, json.items[1]] };
    expect(checkJson(memo, edited)).toMatchObject({ label: "MISMATCH", hashOk: false });
  });
  it("no JSON: scored from the memo, labelled 'inputs not snapshotted'", () => {
    expect(checkJson(memo, null).label).toBe("inputs not snapshotted");
  });
});

describe("scoreMemo (invariant 6: Ŝ from the memo)", () => {
  const out = new Map([["SPYx", { S: -55.04, outcomeTs: w.O, substituted: false, reason: null }], ["NVDAx", { S: 12, outcomeTs: w.O + 3600, substituted: true, reason: null }]]);
  const s = scoreMemo(memo, out, json);
  it("hit, inBand and errors (hand: S=−55.04, Ŝ=−40, band [−110, 30], r=100 bps, b̂₂=−0.3)", () => {
    expect(s[0]).toMatchObject({ ticker: "SPYx", S: -55, hit: true, inBand: true, outcomeSubstituted: false });
    expect(s[0].errModel).toBeCloseTo(15.04, 10); // |−55.04 − (−40)|
    expect(s[0].errB0).toBeCloseTo(55.04, 10); // |S|
    expect(s[0].errB1).toBeCloseTo(44.96, 10); // |S − (−r)| = |−55.04 + 100|
    expect(s[0].errB2).toBeCloseTo(25.04, 10); // |S − (−0.3 × 100)| = |−55.04 + 30|
  });
  it("an NC counts as Ŝ = 0 in the deployed-policy error; hit and inBand stay null", () => {
    expect(s[1]).toMatchObject({ ticker: "NVDAx", nc: true, hit: null, inBand: null, errModel: 12, outcomeSubstituted: true });
  });
  it("the memo wins: a JSON whose item differs cannot change the scored Ŝ", () => {
    const other = { ...json, items: [{ ...json.items[0], shat: 500 }, json.items[1]] };
    expect(scoreMemo(memo, out, other)[0].shat).toBe(-40);
  });
  it("score.ts and lib/score.ts never import the rule engine (no re-derivation path)", () => {
    expect(readFileSync("lib/score.ts", "utf8")).not.toMatch(/from "\.\/rule\.ts"/);
  });
});
