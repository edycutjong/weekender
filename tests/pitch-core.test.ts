import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FETCH_RUN3, codeSpans, deskRecord, gapMinSec, markdownList, readmeAnchor, scoreSummary, verifyTranscript, type ScoreItem } from "../web/pitch-core.ts";

const seal = JSON.parse(readFileSync("data/calls/2026-W50.seal.json", "utf8"));

function fixture(score?: unknown) {
  const root = mkdtempSync(join(tmpdir(), "wd-pitch-"));
  mkdirSync(join(root, "data/calls"), { recursive: true });
  writeFileSync(join(root, "data/calls/2026-W50.seal.json"), JSON.stringify(seal));
  writeFileSync(join(root, "data/calls/2026-W50.call.json"), readFileSync("data/calls/2026-W50.call.json"));
  if (score !== undefined) writeFileSync(join(root, "data/calls/2026-W50.score.json"), JSON.stringify(score));
  return root;
}
const item = (o: Partial<ScoreItem>): ScoreItem => ({
  ticker: "T", nc: true, shat: null, S: 10, hit: null, inBand: null, errModel: 10, errB0: 10, errB1: 20, errB2: 5, outcomeHourUtc: "2026-12-14T15:00:00Z", ...o,
});

describe("deskRecord: the committed seal, call and score", () => {
  it("reads the real 2026-W50 seal and its call JSON, which hashes to the memo", () => {
    const r = deskRecord(process.cwd(), "2026-W50")!;
    expect(r.seal.signature).toBe(seal.signature);
    expect(r.seal.memo.endsWith(`sha256:${r.seal.callSha256}`)).toBe(true);
    expect(createHash("sha256").update(readFileSync("data/calls/2026-W50.call.json")).digest("hex")).toBe(r.seal.callSha256);
    expect(r.call!.items.map((i) => i.ticker)).toEqual(["SPYx", "QQQx", "NVDAx", "TSLAx", "AAPLx", "CRCLx"]);
    // every NO CALL in the memo is an abstain inside the floor in the JSON
    for (const it of r.call!.items) if (r.seal.memo.includes(`${it.ticker}:NC`)) expect(Math.abs(it.model)).toBeLessThan(it.floorBps);
  });
  it("returns null for a block with no seal", () => {
    expect(deskRecord(process.cwd(), "2019-W01")).toBeNull();
  });
  it("shows no score before scripts/score.ts writes one", () => {
    const r = deskRecord(fixture(), "2026-W50")!;
    expect(r.score).toBeNull();
    expect(r.scoreStatus).toBeNull();
  });
  it("joins a score only when it names the sealed signature", () => {
    const items = [item({ ticker: "SPYx" })];
    expect(deskRecord(fixture({ signature: seal.signature, scoredAtUtc: "2026-12-14T16:05:00Z", items }), "2026-W50")!.score!.items).toHaveLength(1);
    expect(deskRecord(fixture({ signature: "someoneElse", scoredAtUtc: "x", items }), "2026-W50")!.score).toBeNull();
  });
  it("passes a status-only score file through as a status (withheld, late)", () => {
    const r = deskRecord(fixture({ signature: seal.signature, status: "withheld" }), "2026-W50")!;
    expect(r.score).toBeNull();
    expect(r.scoreStatus).toBe("withheld");
  });
});

describe("scoreSummary", () => {
  it("counts NO CALL against the baselines by |error|, and right-way only on calls made", () => {
    const s = scoreSummary([
      item({ ticker: "A", S: -40, errModel: 40, errB1: 90, errB2: 30 }),
      item({ ticker: "B", S: 15, errModel: 15, errB1: 10, errB2: 20 }),
      item({ ticker: "C", nc: false, shat: 50, S: 60, hit: true, inBand: true, errModel: 10, errB1: 5, errB2: 70 }),
      item({ ticker: "D", S: null, errModel: null, errB1: null, errB2: null }),
    ]);
    expect(s).toMatchObject({ tickers: 4, measured: 3, noCall: 3, called: 1, rightWay: 1, inBand: 1 });
    expect(s.beatsBackToFriday).toEqual({ k: 1, of: 3 });
    expect(s.beatsUnsplit).toEqual({ k: 2, of: 3 });
    expect(s.largestOpenMove!.ticker).toBe("C");
  });
});

describe("README readers", () => {
  it("lifts a numbered list verbatim from under its heading and stops at the next heading", () => {
    const md = "## A\n### Honest limits (2)\n1. First `x` limit.\n2. Second\n   continued.\n### Next\n3. not this";
    expect(markdownList(md, "Honest limits")).toEqual(["First `x` limit.", "Second continued."]);
    expect(markdownList(md, "Missing")).toEqual([]);
  });
  it("finds the honest limits in the real README", () => {
    const got = markdownList(readFileSync("README.md", "utf8"), "Honest limits");
    expect(got.length).toBeGreaterThanOrEqual(3);
    for (const l of got) expect(l.length).toBeGreaterThan(20);
  });
  it("builds GitHub heading anchors (emoji and punctuation dropped)", () => {
    const md = "## 🏆 CoinGecko Integration: How CoinGecko API is used\n### Honest limits (6)\n## 🚀 Getting Started";
    expect(readmeAnchor(md, "CoinGecko Integration")).toBe("#-coingecko-integration-how-coingecko-api-is-used");
    expect(readmeAnchor(md, "Honest limits")).toBe("#honest-limits-6");
    expect(readmeAnchor(md, "Getting Started")).toBe("#-getting-started");
    expect(readmeAnchor(md, "Nope")).toBe("");
  });
  it("splits inline code spans", () => {
    expect(codeSpans("a `b` c")).toEqual([{ code: false, text: "a " }, { code: true, text: "b" }, { code: false, text: " c" }]);
  });
});

describe("verify transcript", () => {
  it("parses the committed pnpm verify receipt", () => {
    const t = verifyTranscript(readFileSync("docs/receipts/verify-offline-2026-12-14.txt", "utf8"));
    expect(t.summary).not.toBeNull();
    expect(t.summary!.failed).toBe(0);
    expect(t.summary!.passed).toBe(t.checks.filter((c) => c.ok).length);
    expect(t.checks.some((c) => c.text.startsWith("mainnet 2026-W50: sha256(call.json) = memo sha256"))).toBe(true);
  });
});

describe("pinned numbers match their files", () => {
  it("FETCH_RUN3 equals the run-3 fetch summaries in logs/", () => {
    const six = JSON.parse(readFileSync("logs/fetch-summary-SPYx-QQQx-NVDAx-TSLAx-AAPLx-CRCLx.json", "utf8"));
    const m = JSON.parse(readFileSync("logs/fetch-summary-MSTRx.json", "utf8"));
    expect(six.calls.requests).toBe(FETCH_RUN3.sixTickers);
    expect(m.calls.requests).toBe(FETCH_RUN3.mstrx);
    expect(six.calls.http429 + m.calls.http429).toBe(FETCH_RUN3.http429);
    expect(six.startedAt.replace(/\.\d+Z$/, "Z")).toBe(FETCH_RUN3.startedAtUtc);
  });
  it("gapMinSec", () => {
    expect(gapMinSec("2026-12-14T00:45:18.283Z", "2026-12-14T00:56:09.746Z")).toEqual({ min: 10, sec: 51 });
  });
});
