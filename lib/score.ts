// Scoring (protocol invariants 2 and 6). Reads the call from the memo, never re-derives Ŝ; the JSON (when it exists) must hash to the memo's
// sha256 field and reproduce its call field, else MISMATCH and the score is withheld. Pure functions; I/O lives in scripts/score.ts.
import type { Weekend } from "./calendar.ts";
import { callSha256, memoBody, type CallJson, type ParsedMemo } from "./canonical.ts";

export type Cohort = "main" | "later-information";

export interface SealCheck { accepted: boolean; late: boolean; malformed: boolean; cohort: Cohort; sealLagMin: number; why: string | null }

/** One definition of late (blockTime ≥ open) and one information cutoff for every seal (blockTime > A + laterInformationMin). */
export function checkSeal(memo: ParsedMemo, blockTime: number, w: Weekend, laterInformationMin: number): SealCheck {
  const sealLagMin = Math.round((blockTime - w.A) / 60);
  const cohort: Cohort = blockTime > w.A + laterInformationMin * 60 ? "later-information" : "main";
  if (memo.kind === "malformed") return { accepted: false, late: false, malformed: true, cohort, sealLagMin, why: `malformed: ${memo.why}` };
  if (blockTime >= w.open) return { accepted: false, late: true, malformed: false, cohort, sealLagMin, why: "late: blockTime ≥ open" };
  return { accepted: true, late: false, malformed: false, cohort, sealLagMin, why: null };
}

export interface JsonCheck { present: boolean; hashOk: boolean | null; bodyOk: boolean | null; label: "verified" | "MISMATCH" | "inputs not snapshotted" }

export function checkJson(memo: Extract<ParsedMemo, { kind: "call" }>, json: CallJson | null): JsonCheck {
  if (!json) return { present: false, hashOk: null, bodyOk: null, label: "inputs not snapshotted" };
  const hashOk = callSha256(json) === memo.sha256;
  const bodyOk = memoBody(json) === memo.body;
  return { present: true, hashOk, bodyOk, label: hashOk && bodyOk ? "verified" : "MISMATCH" };
}

export interface Outcome { S: number | null; outcomeTs: number | null; substituted: boolean; reason: string | null }

export interface ScoreItem {
  ticker: string; nc: boolean; shat: number | null; lo: number | null; hi: number | null;
  S: number | null; outcomeHourUtc: string | null; outcomeSubstituted: boolean; outcomeReason: string | null;
  hit: boolean | null; inBand: boolean | null;
  errModel: number | null; errB0: number | null; errB1: number | null; errB2: number | null;
}

const iso = (s: number) => new Date(s * 1000).toISOString().replace(".000Z", "Z");

/**
 * Score every ticker of a call memo against its outcome. Ŝ, lo, hi come from the memo (whole bps). Deployed-policy error counts an
 * NC as Ŝ = 0. Baselines B1/B2 need P(F)/P(A) and b̂₂ from a VERIFIED JSON; without it they are null (chain-only seal).
 */
export function scoreMemo(memo: Extract<ParsedMemo, { kind: "call" }>, outcomes: Map<string, Outcome>, json: CallJson | null): ScoreItem[] {
  return memo.items.map((it) => {
    const o = outcomes.get(it.ticker) ?? { S: null, outcomeTs: null, substituted: false, reason: "no outcome fetched" };
    const j = json?.items.find((x) => x.ticker === it.ticker) ?? null;
    const S = o.S;
    const has = S !== null;
    const deployed = it.nc ? 0 : it.shat!;
    return {
      ticker: it.ticker, nc: it.nc, shat: it.shat, lo: it.lo, hi: it.hi,
      S: has ? Math.round(S * 10) / 10 : null, outcomeHourUtc: o.outcomeTs ? iso(o.outcomeTs) : null, outcomeSubstituted: o.substituted, outcomeReason: o.reason,
      hit: has && !it.nc ? Math.sign(S) === Math.sign(it.shat!) : null,
      inBand: has && !it.nc && it.lo !== null && it.hi !== null ? S >= it.lo && S <= it.hi : null,
      errModel: has ? Math.abs(S - deployed) : null,
      errB0: has ? Math.abs(S) : null,
      errB1: has && j?.rBps != null ? Math.abs(S + j.rBps) : null,
      errB2: has && j?.rBps != null && json?.b2hat != null ? Math.abs(S - json.b2hat * j.rBps) : null,
    };
  });
}

export interface SealRow { signature: string; signer: string | null; slot: number; blockTime: number | null; failed: boolean; kind: string; blockId: string | null; accepted: boolean }
export type Standing = "counted" | "duplicate" | "not-desk" | "not-counted";

/**
 * First valid seal per wallet per weekend counts; later ones are duplicates (complexity.md L5). A "wd1|" call memo counts only when the desk
 * signed it. Not counted: failed transactions, late or malformed seals, rows that are not seals.
 */
export function standings(rows: SealRow[], desk: string): Map<string, Standing> {
  const out = new Map<string, Standing>();
  const groups = new Map<string, SealRow[]>();
  for (const r of rows) {
    if (r.failed || !r.accepted || !r.blockId || (r.kind !== "call" && r.kind !== "outside")) { out.set(r.signature, "not-counted"); continue; }
    if (r.kind === "call" && r.signer !== desk) { out.set(r.signature, "not-desk"); continue; }
    const k = `${r.kind}|${r.signer}|${r.blockId}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  for (const g of groups.values()) {
    g.sort((a, b) => a.slot - b.slot || (a.blockTime ?? 0) - (b.blockTime ?? 0) || (a.signature < b.signature ? -1 : 1));
    g.forEach((r, i) => out.set(r.signature, i === 0 ? "counted" : "duplicate"));
  }
  return out;
}
