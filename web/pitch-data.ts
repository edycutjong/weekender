import "server-only";
// The numbers /pitch and /judge print, assembled from the loaders the rest of the site already uses (web/data.ts) and the committed
// seal/call/score files (web/pitch-core.ts). Read at build time: when scripts/score.ts writes data/calls/<block>.score.json and the site
// is rebuilt, both pages show the score without a code change. The chain-first view of the same seal is `/` (liveCall).
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import spike from "../docs/receipts/spike.json";
import bench from "../docs/receipts/bench-2026-12-12.json";
import { bt, blockTimes, frontReplay, receipts, rehearsalSeal, RULE_SHA, upcomingBlock, web, DESK, explorerTx } from "./data";
import { decomposition } from "./format";
import { FETCH_RUN3, deskRecord, gapMinSec, markdownList, readmeAnchor, scoreSummary, verifyTranscript } from "./pitch-core";

const ROOT = process.cwd();
export const REPO = "https://github.com/edycutjong/weekender";
export const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://weekender.edycu.dev";
export const VERIFY_RECEIPT = "docs/receipts/verify-offline-2026-12-14.txt";
export const blob = (path: string, line?: number) => `${REPO}/blob/main/${path}${line ? `#L${line}` : ""}`;
export const tree = (path: string) => `${REPO}/tree/main/${path}`;

export function pitchFacts() {
  const blockId = upcomingBlock();
  const times = blockTimes(blockId);
  const record = deskRecord(ROOT, blockId);
  const score = record?.score ? { ...record.score, summary: scoreSummary(record.score.items) } : null;

  // the weekend while the NYSE is shut: Friday's close → Monday's bell of the live block
  const darkHours = (Date.parse(times.open) - Date.parse(times.F)) / 3600e3;
  const last = web.weekends.at(-1)!;
  const volLast = Object.values(last.items).reduce((s, it) => s + it.volUsdWhileShut, 0);
  const volAll = web.weekends.reduce((s, w) => s + Object.values(w.items).reduce((a, it) => a + it.volUsdWhileShut, 0), 0);
  const pools = Object.values(web.pools).reduce((s, p) => s + p.length, 0);
  const candles = Object.values(web.pools).reduce((s, p) => s + p.reduce((a, x) => a + (x as { candles: number }).candles, 0), 0);

  // the front page's example, by the same rule (largest |weekend move| on the latest weekend with a call)
  const { weekend: shown } = frontReplay();
  const tk = web.tickers.reduce((a, b) => (Math.abs(shown.items[b]?.rBps ?? 0) > Math.abs(shown.items[a]?.rBps ?? 0) ? b : a));
  const ex = shown.items[tk];
  const split = decomposition(ex.rBps, ex.sBps);

  const seal = record?.seal ?? null;
  const fetches = seal?.fetches ?? [];
  const fetchGap = fetches.length >= 2 ? gapMinSec(fetches[0].at, fetches[1].at) : null;
  const toBellMin = seal ? Math.round((Date.parse(times.open) - seal.blockTime * 1000) / 60e3) : null;

  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  const verify = verifyTranscript(readFileSync(join(ROOT, VERIFY_RECEIPT), "utf8"));
  const floors = record?.call?.items.map((i) => i.floorBps) ?? [];
  // the bytes /raw/calls/mainnet-<block>.call.json serves (scripts/web_public.ts copies them byte for byte), hashed here at build time
  const callFile = join(ROOT, `data/calls/${blockId}.call.json`);
  const callFileSha = existsSync(callFile) ? createHash("sha256").update(readFileSync(callFile)).digest("hex") : null;

  return {
    blockId, times, record, score, darkHours,
    last: { id: last.id, volUsd: volLast, darkHours: (Date.parse(last.open) - Date.parse(last.F)) / 3600e3, weekend: last }, volAll, evaluatedWeekends: web.weekends.length, pools, candles, tickers: web.tickers, coinIds: web.coinIds,
    example: { weekend: shown, ticker: tk, item: ex, split },
    seal, fetchGap, toBellMin, callFileSha, rawCallPath: `/raw/calls/mainnet-${blockId}.call.json`, floorRange: floors.length ? { lo: Math.min(...floors), hi: Math.max(...floors) } : null,
    bt, rule: { sha: RULE_SHA, ...receipts.rule }, recordReceipt: receipts.record, rehearsal: rehearsalSeal(), desk: DESK,
    cg: { run3: FETCH_RUN3, spikeEndpoints: spike.distinctEndpointCount as number, spikeCalls: spike.calls.requests as number, spikeOk: spike.calls.ok as number, rateLimit: spike.key.rateLimitPerMinute as number },
    limits: markdownList(readme, "Honest limits"),
    anchors: {
      coingecko: readmeAnchor(readme, "How CoinGecko API is used"), solana: readmeAnchor(readme, "How Solana is used"),
      limits: readmeAnchor(readme, "Honest limits"), wrong: readmeAnchor(readme, "What we got wrong"), start: readmeAnchor(readme, "Getting Started"),
      matrix: readmeAnchor(readme, "Run matrix"), receipts: readmeAnchor(readme, "Receipts"),
    },
    bench: { file: "docs/receipts/bench-2026-12-12.md", at: bench.measuredAtUtc, cloneToFirstPageSec: bench.coldClone.totalCloneToFirstPageSec, backtestSec: bench.backtest.sec, reproduces: bench.backtest.reproducesCommittedFile },
    verify,
    explorerTx,
  };
}
export type PitchFacts = ReturnType<typeof pitchFacts>;

/** Money with one decimal in millions, the way the front page prints volume. */
export const usdM = (x: number) => `$${(x / 1e6).toFixed(1)}M`;
export const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;
export const minus = (s: string) => s.replace(/^-/, "−");
export const hhmm = (iso: string) => iso.slice(11, 16);
