// Shapes shared by server pages and client components (data/web/weekends.json, written by scripts/web_data.ts).
export interface WebItem {
  trace: (number | null)[]; stale: number[]; kA: number; kO: number;
  volUsdWhileShut: number; coinAtA: { ts: string; usd: number; gapBps: number } | null; coinSnapBps: number | null;
  pF: number; pA: number; pO: number; oUsedUtc: string; substituted: boolean; fresh: boolean;
  rBps: number; rSolBps: number; beta: number; sBps: number; restBps: number;
  S: number; model: number; status: "call" | "abstain"; shat: number | null; deployed: number;
  lo: number | null; hi: number | null; floorBps: number; b1: number; b2: number;
  err: { model: number; b0: number; b1: number; b2: number };
}
export interface WebWeekend {
  id: string; sunday: string; F: string; A: string; open: string; O: string; darkStart: string;
  holidayMonday: boolean; season: "EST" | "EDT"; hours: number;
  fit: { ahat: number; chat: number; b2hat: number };
  sol: (number | null)[]; items: Record<string, WebItem>;
}
export interface Featured { block: string; ticker: string; value: number }
export interface WebData {
  v: 1; ruleHash: string; fixtureSha256: string; backtestSha256: string; tickers: string[];
  coinIds: Record<string, string | null>;
  pools: Record<string, { addr: string; quote: string; dex: string; reserveUsd: number; candles: number }[]>;
  fixtureCutoffUtc: string; fixtureCutAtUtc: string;
  weekends: WebWeekend[]; featured: { largestSol: Featured | null; largestError: Featured | null; rule: string };
}

/** A sealed call as the page renders it: from the memo on chain (always) and the committed call JSON (when present). */
export interface LiveItem { ticker: string; nc: boolean; shat: number | null; lo: number | null; hi: number | null; floorBps?: number; rBps?: number; sBps?: number; restBps?: number; reason?: string | null }
export interface LiveScoreItem { ticker: string; S: number | null; hit: boolean | null; inBand: boolean | null; errModel: number | null; errB0: number | null; errB1: number | null; errB2: number | null; outcomeHourUtc: string | null; nc: boolean }
export interface LiveCall {
  blockId: string; cluster: "mainnet" | "devnet"; signature: string; slot: number; blockTime: number; signer: string;
  memo: string; sha256: string; ruleHash8: string; anchor: string; items: LiveItem[];
  json: "committed" | "chain-only"; late: boolean; cohort: "main" | "later-information"; sealLagMin: number;
  score: { items: LiveScoreItem[]; scoredAtUtc: string | null } | null;
}
