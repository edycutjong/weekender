// RULE.md is the single source of every rule constant: this module parses its one ```json block (under "## Constants").
// The rule hash is sha256 of the RULE.md file bytes, so prose and constants are bound together; any edit is a new rule version.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type { Ticker } from "./tickers.ts";
import type { StitchParams } from "./stitch.ts";

export interface RuleConstants {
  version: number;
  tickers: Ticker[];
  spareTicker: Ticker;
  series: "primary";
  anchorUtc: { weekday: "Sunday"; hour: number };
  staleMaxMin: number;
  windowHours: number;
  betaDark: { lookbackWeekends: number; maxLookbackWeekends: number; minWindows: number };
  betaOpen: { windowHours: number; lookbackWeeks: number; minWindows: number };
  fit: { minEarlierWeekends: number; minOwnRows: number };
  band: { lo: number; hi: number; minResiduals: number };
  floor: { minBps: number; noiseMultiple: number; trailingDays: number; hours: string; measuredAt: string | null; floorBps: Record<string, number | null> };
  outcome: { openPlusMin: number; ladderSteps: number; oGate: string };
  laterInformationMin: number;
  levelShift: { jumpPct: number; medianPct: number; medianWindowHours: number };
  pools: { minHistoryHours: number; minReserveUsd: number; primaryQuotes: string[]; robustnessQuotes: string[]; outlierPct: number; outlierMinPools: number; transientJumpPct: number };
  exclusionReportPct: number;
  tag: { firstTryLamports: number; fallbackLamports: number };
  bootstrap: { seed: number; resamples: number };
  memo: { program: string; callPrefix: string; rulePrefix: string; outsidePrefix: string; recordPrefix: string };
}

export interface LoadedRule { path: string; text: string; sha256: string; hash8: string; constants: RuleConstants }

export function parseRule(text: string, path = "RULE.md"): LoadedRule {
  const sec = text.indexOf("## Constants");
  if (sec < 0) throw new Error(`${path}: no "## Constants" section`);
  const m = text.slice(sec).match(/```json\n([\s\S]*?)\n```/);
  if (!m) throw new Error(`${path}: no json block under "## Constants"`);
  const constants = JSON.parse(m[1]) as RuleConstants;
  const sha256 = createHash("sha256").update(text, "utf8").digest("hex");
  return { path, text, sha256, hash8: sha256.slice(0, 8), constants };
}

export const loadRule = (path = "RULE.md"): LoadedRule => parseRule(readFileSync(path, "utf8"), path);

export function stitchParams(c: RuleConstants, series: "primary" | "all" = "primary"): StitchParams {
  return {
    series, minReserveUsd: c.pools.minReserveUsd, minHistoryHours: c.pools.minHistoryHours, outlierPct: c.pools.outlierPct,
    transientJumpPct: c.pools.transientJumpPct, levelShiftJumpPct: c.levelShift.jumpPct, levelShiftMedianPct: c.levelShift.medianPct,
  };
}
