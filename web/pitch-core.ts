// Pure readers behind /pitch and /judge. No "server-only" here so the tests can import it; the pages call it through web/pitch-data.ts.
// Everything returned is read from a committed file; nothing is typed in except FETCH_RUN3, which tests/pitch-core.test.ts pins to logs/.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** data/calls/<block>.seal.json — the human's seal record, written by scripts/seal.ts after the transaction finalised. */
export interface SealRecord {
  blockId: string; cluster: "mainnet" | "devnet"; signature: string; slot: number; blockTime: number; blockTimeUtc: string; signer: string;
  memo: string; bytes: number; callSha256: string; inputsSha256: string; ruleSha256: string; sealLagMin: number; beforeOpen: boolean;
  cohort: "main" | "later-information"; explorer: string; chainRecord: string;
  fetches: { calls: number; pools: number; merged: number; changed: number; solPoints: number; at: string }[];
}
/** One ticker of data/calls/<block>.call.json (the JSON the memo hashes). */
export interface CallItem {
  ticker: string; status: "call" | "abstain"; reason: string | null; model: number; floorBps: number; shat: number | null;
  lo: number | null; hi: number | null; rBps: number; rSolBps: number; sBps: number; restBps: number; beta: number; betaWeekends: number;
}
/** One ticker of data/calls/<block>.score.json (scripts/score.ts → lib/score.ts scoreMemo). */
export interface ScoreItem {
  ticker: string; nc: boolean; shat: number | null; S: number | null; hit: boolean | null; inBand: boolean | null;
  errModel: number | null; errB0: number | null; errB1: number | null; errB2: number | null; outcomeHourUtc: string | null;
}
export interface DeskRecord {
  seal: SealRecord;
  call: { anchorUtc: string; openUtc: string; outcomeUtc: string; builtAtUtc: string; items: CallItem[] } | null;
  /** present only when score.json exists AND names the sealed signature (the rule web/data.ts liveCall also applies) */
  score: { scoredAtUtc: string; outcomeUtc: string | null; items: ScoreItem[] } | null;
  /** a score file that carries no items: "late", "malformed" or "withheld" (scripts/score.ts) */
  scoreStatus: string | null;
}

const readJson = (root: string, rel: string) => {
  const f = join(root, rel);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
};

/** The committed record of a desk seal: seal + call JSON + score, joined only when they name the same transaction. */
export function deskRecord(root: string, blockId: string): DeskRecord | null {
  const seal = readJson(root, `data/calls/${blockId}.seal.json`) as SealRecord | null;
  if (!seal || seal.blockId !== blockId) return null;
  const c = readJson(root, `data/calls/${blockId}.call.json`);
  const call = c && c.blockId === blockId
    ? { anchorUtc: c.anchorUtc, openUtc: c.openUtc, outcomeUtc: c.outcomeUtc, builtAtUtc: c.builtAtUtc, items: c.items as CallItem[] }
    : null;
  const s = readJson(root, `data/calls/${blockId}.score.json`);
  const mine = s && s.signature === seal.signature;
  return {
    seal, call,
    score: mine && Array.isArray(s.items) ? { scoredAtUtc: s.scoredAtUtc, outcomeUtc: s.outcomeUtc ?? null, items: s.items as ScoreItem[] } : null,
    scoreStatus: mine && !Array.isArray(s.items) ? String(s.status ?? "unscored") : null,
  };
}

/** What a scored weekend adds up to. NO CALL is scored as a deployed 0, so its error is |S|: the "no move" baseline's. */
export function scoreSummary(items: ScoreItem[]) {
  const measured = items.filter((i) => i.S !== null);
  const called = measured.filter((i) => !i.nc && i.hit !== null);
  const lowerThan = (k: "errB1" | "errB2") => measured.filter((i) => i[k] !== null && i.errModel !== null && i.errModel < (i[k] as number)).length;
  const comparable = (k: "errB1" | "errB2") => measured.filter((i) => i[k] !== null && i.errModel !== null).length;
  return {
    tickers: items.length, measured: measured.length, noCall: items.filter((i) => i.nc).length,
    called: called.length, rightWay: called.filter((i) => i.hit).length,
    inBand: called.filter((i) => i.inBand).length,
    beatsBackToFriday: { k: lowerThan("errB1"), of: comparable("errB1") },
    beatsUnsplit: { k: lowerThan("errB2"), of: comparable("errB2") },
    largestOpenMove: measured.reduce<ScoreItem | null>((a, b) => (a === null || Math.abs(b.S!) > Math.abs(a.S!) ? b : a), null),
  };
}

/** A numbered list under a markdown heading (e.g. README "### Honest limits"), items verbatim minus the "1. " marker. */
export function markdownList(md: string, headingStartsWith: string): string[] {
  const lines = md.split("\n");
  const i = lines.findIndex((l) => /^#{2,4}\s/.test(l) && l.replace(/^#+\s*/, "").startsWith(headingStartsWith));
  if (i < 0) return [];
  const out: string[] = [];
  for (const l of lines.slice(i + 1)) {
    if (/^#{1,4}\s/.test(l)) break;
    const m = l.match(/^\s*\d+\.\s+(.*)$/);
    if (m) out.push(m[1].trim());
    else if (out.length && /^\s{2,}\S/.test(l)) out[out.length - 1] += ` ${l.trim()}`;
  }
  return out;
}

/** Split markdown inline code so a page can render `code` spans without a markdown library. */
export function codeSpans(s: string): { code: boolean; text: string }[] {
  return s.split(/(`[^`]+`)/).filter(Boolean).map((p) => (p.startsWith("`") && p.endsWith("`") ? { code: true, text: p.slice(1, -1) } : { code: false, text: p.replace(/\*\*/g, "") }));
}

/** A committed `pnpm verify` transcript: its lines and the final PASS/FAIL summary. */
export function verifyTranscript(text: string) {
  const lines = text.split("\n").map((l) => l.trimEnd()).filter(Boolean);
  const m = text.match(/(PASS|FAIL) verify_offline: (\d+) passed, (\d+) failed, ([\d.]+) s, no network/);
  return {
    lines,
    summary: m ? { verdict: m[1] as "PASS" | "FAIL", passed: +m[2], failed: +m[3], seconds: +m[4] } : null,
    checks: lines.filter((l) => /^(PASS|FAIL)\s{2}/.test(l)).map((l) => ({ ok: l.startsWith("PASS"), text: l.replace(/^(PASS|FAIL)\s+/, "") })),
  };
}

/**
 * CoinGecko fetch run 3 (2026-12-12), from logs/fetch-summary-SPYx-QQQx-NVDAx-TSLAx-AAPLx-CRCLx.json and logs/fetch-summary-MSTRx.json.
 * logs/ is not deployed (.vercelignore), so the totals are written here and tests/pitch-core.test.ts fails if they drift from the files.
 */
export const FETCH_RUN3 = { sixTickers: 1011, mstrx: 336, http429: 0, startedAtUtc: "2026-12-12T02:44:44Z" } as const;

/** Whole minutes and seconds between two ISO times, for "fetched twice, 10 min 51 s apart". */
export function gapMinSec(aIso: string, bIso: string) {
  const s = Math.round(Math.abs(Date.parse(bIso) - Date.parse(aIso)) / 1000);
  return { min: Math.floor(s / 60), sec: s % 60 };
}

/** GitHub's anchor for a README heading that contains `text` (emoji and punctuation dropped, spaces → hyphens); "" when absent. */
export function readmeAnchor(md: string, text: string): string {
  const h = md.split("\n").find((l) => /^#{1,4}\s/.test(l) && l.includes(text));
  if (!h) return "";
  const slug = h.replace(/^#+\s/, "").toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
  return `#${slug}`;
}
