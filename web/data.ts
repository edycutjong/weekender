import "server-only";
// Everything a page shows comes from here: the committed backtest (data/backtest.json), its page-ready view (data/web/weekends.json),
// the committed sealed-call files (data/calls/) and the chain (the desk's memos). Nothing is typed in by hand.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import webJson from "../data/web/weekends.json";
import backtestJson from "../data/backtest.json";
import ruleFreeze from "../docs/receipts/rule-freeze.json";
import recordDevnet from "../docs/receipts/record-devnet.json";
import { weekendFor, sundayOfBlock } from "../lib/calendar.ts";
import { checkJson } from "../lib/score.ts";
import { loadRule } from "../lib/ruleConstants.ts";
import type { CallJson } from "../lib/canonical.ts";
import { DESK, deskMemos, getTx, txSigner, explorerTx, rpcFor, type Cluster } from "./chain.ts";
import type { LiveCall, LiveItem, WebData } from "./types.ts";

export const web = webJson as unknown as WebData;
export const bt = backtestJson as any;
export const RULE_SHA = bt.ruleHash as string;
export const RULE_HASH8 = RULE_SHA.slice(0, 8);
export const BACKTEST_SHA = web.backtestSha256;

const ROOT = process.cwd();
const readJson = (p: string) => { const f = join(ROOT, p); return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; };

export const iso = (t: number) => new Date(t * 1000).toISOString().replace(".000Z", "Z");

/** Weekend timing for a block id, all as ISO strings for the client. */
export function blockTimes(blockId: string) {
  const w = weekendFor(sundayOfBlock(blockId));
  return { id: w.id, sunday: w.sunday, F: iso(w.F), A: iso(w.A), open: iso(w.open), O: iso(w.O), nextSession: w.nextSession, lastSession: w.lastSession };
}

/** Roll number: weekends since the xStocks launch (2025-W26 = roll 1), the chart number printed in the margin. */
export function rollOf(blockId: string) {
  const first = Date.parse(`${sundayOfBlock("2025-W26")}T00:00:00Z`), s = Date.parse(`${sundayOfBlock(blockId)}T00:00:00Z`);
  return Math.round((s - first) / (7 * 86400e3)) + 1;
}

export { upcomingBlock } from "../lib/calendar.ts";

export const latestReplay = () => web.weekends.at(-1)!;
/**
 * The front page's roll, chosen by rule: the latest evaluated weekend in which the frozen rule made at least one call (so a HIT or MISS is
 * on screen), plus the later weekends where it abstained on every ticker (named in the banner, never hidden).
 */
export function frontReplay() {
  const W = web.weekends;
  let i = W.length - 1;
  while (i > 0 && !Object.values(W[i].items).some((it) => it.status === "call")) i--;
  return { weekend: W[i], allAbstainAfter: W.slice(i + 1).map((w) => w.id) };
}
export const replayById = (id: string) => web.weekends.find((w) => w.id === id) ?? null;

/** Desk receipts already on chain (devnet): the rule freeze and the backtest record. */
export const receipts = {
  rule: {
    kind: "rule" as const, cluster: "devnet" as Cluster, memo: `wd1rule|${RULE_SHA}`,
    signature: (ruleFreeze as any).chain.devnet.signature as string, blockTimeUtc: (ruleFreeze as any).chain.devnet.blockTimeUtc as string,
    file: "/raw/RULE.md", fileName: "RULE.md", frozenAt: (ruleFreeze as any).frozenAt as string,
    firstCommit: (ruleFreeze as any).firstCommit as string, pushedAtUtc: (ruleFreeze as any).githubPush.pushedAtUtc as string,
  },
  record: {
    kind: "record" as const, cluster: "devnet" as Cluster, memo: (recordDevnet as any).memo as string,
    signature: (recordDevnet as any).signature as string, blockTimeUtc: (recordDevnet as any).blockTimeUtc as string,
    file: "/raw/backtest.json", fileName: "data/backtest.json",
  },
};

/** The devnet replay seal of 2026-W49 (a rehearsal sealed after that weekend: labelled late / later information, never "sealed at the time"). */
export function rehearsalSeal() {
  const s = readJson("data/rehearsal/devnet-2026-W49/seal.json");
  return s ? { ...s, file: "/raw/calls/devnet-2026-W49.call.json" } : null;
}

/**
 * The desk's mainnet call for a block, read from the chain (authoritative: a seal made after a deploy still shows up), joined with the
 * committed call JSON and score when they exist. Returns { call: null } before the seal, or { error } when the RPC fails.
 */
export async function liveCall(blockId: string): Promise<{ call: LiveCall | null; error: string | null; rpc: { keyed: boolean } }> {
  const rpcInfo = { keyed: rpcFor("mainnet").keyed };
  let memos;
  try { memos = await deskMemos("mainnet"); } catch (e: any) { return { call: null, error: `mainnet RPC read failed: ${e.message}`, rpc: rpcInfo }; }
  // the first valid desk call for the block (one-seal-per-block: a later duplicate never replaces it)
  const cands = memos.filter((m) => m.parsed.kind === "call" && m.parsed.blockId === blockId).sort((a, b) => a.slot - b.slot);
  // At most MAX_SIGNER_CHECKS candidates are signer-checked (anyone can post a wd1| memo to the desk address; only the desk's counts).
  for (const m of cands.slice(0, 25)) {
    let tx: any = null;
    try { tx = await getTx(m.signature, "mainnet"); } catch { /* fall through to the next candidate */ }
    if (!tx || txSigner(tx) !== DESK.mainnet) continue;
    const p = m.parsed as Extract<typeof m.parsed, { kind: "call" }>;
    const w = weekendFor(sundayOfBlock(blockId));
    // The committed call JSON is used only when it hashes to the memo and reproduces its call field (the scorer's own check); else chain-only.
    const jsonRaw = readJson(`data/calls/${blockId}.call.json`) as CallJson | null;
    const json = jsonRaw && checkJson(p, jsonRaw).label === "verified" ? jsonRaw : null;
    const jsonItems: Record<string, any> = {};
    if (json?.items) for (const it of json.items) jsonItems[it.ticker] = it;
    const items: LiveItem[] = p.items.map((it) => ({
      ...it,
      floorBps: jsonItems[it.ticker]?.floorBps, rBps: jsonItems[it.ticker]?.rBps, sBps: jsonItems[it.ticker]?.sBps,
      restBps: jsonItems[it.ticker]?.restBps, reason: jsonItems[it.ticker]?.reason ?? null,
    }));
    const scoreRaw = readJson(`data/calls/${blockId}.score.json`);
    const score = scoreRaw?.signature === m.signature ? scoreRaw : null; // a score file for some other signature is never shown
    const sealLagMin = Math.round((m.blockTime - w.A) / 60);
    return {
      call: {
        blockId, cluster: "mainnet", signature: m.signature, slot: m.slot, blockTime: m.blockTime, signer: DESK.mainnet,
        memo: m.memo, sha256: p.sha256, ruleHash8: p.ruleHash8, anchor: p.anchor, items,
        json: json ? "committed" : "chain-only", late: m.blockTime >= w.open,
        cohort: m.blockTime > w.A + loadRule().constants.laterInformationMin * 60 ? "later-information" : "main", sealLagMin,
        score: score?.items ? { items: score.items, scoredAtUtc: score.scoredAtUtc ?? null } : null,
      },
      error: null, rpc: rpcInfo,
    };
  }
  return { call: null, error: null, rpc: rpcInfo };
}

export { DESK, explorerTx };

/** Formatting helpers (bps with sign and unit, money, times). */
export const fmtBps = (x: number | null | undefined, d = 0) => (x === null || x === undefined ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(d)}`);
export const fmtUsd = (x: number) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(0)}k` : `$${x.toFixed(0)}`);
