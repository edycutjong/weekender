// Invariant 4 behaviourally (the live path = the rule on the same data), canonical re-read stability, and seal.ts refusals (spawned, no network).
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { buildWorld, synthRule, SYN_TICKERS } from "./helpers/synth.ts";
import { runRule } from "../lib/rule.ts";
import { makeProvider } from "../lib/rawstore.ts";
import { stitchParams } from "../lib/ruleConstants.ts";
import { callFromSnapshot, toCallJson } from "../lib/callbuild.ts";
import { makeSnapshot, snapshotBytes, readSnapshotGz } from "../lib/snapshot.ts";
import { isoWeekId } from "../lib/calendar.ts";
import { canonical, memoBody, callSha256 } from "../lib/canonical.ts";

const rule = synthRule();
const world = buildWorld();
const last = world.weekends.at(-1)!;
const blockId = isoWeekId(last.sunday);

describe("invariant 4: the sealed call IS the rule's call", () => {
  it("callFromSnapshot (the seal path) returns exactly runRule's last call on the same data, through a gzip round trip", () => {
    const direct = runRule({ rule, weekends: world.weekends, sol: world.sol, series: makeProvider(world.pools, stitchParams(rule.constants)), tickers: SYN_TICKERS }).at(-1)!;
    const snap = makeSnapshot(rule, blockId, last.A, world.pools, world.sol);
    const { snap: back, sha256 } = readSnapshotGz(snapshotBytes(snap).gz);
    expect(sha256).toBe(snapshotBytes(snap).sha256);
    const viaSeal = callFromSnapshot(rule, back).calls.at(-1)!;
    expect(viaSeal.items.map((x) => [x.ticker, x.model, x.lo, x.hi, x.status])).toEqual(direct.items.map((x) => [x.ticker, x.model, x.lo, x.hi, x.status]));
    expect([viaSeal.ahat, viaSeal.chat, viaSeal.b2hat]).toEqual([direct.ahat, direct.chat, direct.b2hat]);
  });
  it("the call JSON is stored at canonical precision: re-reading it cannot flip a whole-bps memo digit (12.46 → 12.5 → 13 case)", () => {
    const wc = runRule({ rule, weekends: world.weekends, sol: world.sol, series: makeProvider(world.pools, stitchParams(rule.constants)), tickers: SYN_TICKERS }).at(-1)!;
    const forced = { ...wc, items: wc.items.map((it, k) => ({ ...it, shat: k ? -12.46 : 12.46, model: k ? -12.46 : 12.46, lo: 12.449, hi: 50.5, status: "call" as const })) };
    const call = toCallJson(rule, forced, { builtAt: last.A + 600, cluster: "localnet", replay: true, inputsSha256: "0".repeat(64), blockId });
    const reread = JSON.parse(canonical(call));
    expect(memoBody(reread)).toBe(memoBody(call));
    expect(callSha256(reread)).toBe(callSha256(call));
    expect(memoBody(call)).toBe("SPYx:13:12:51,NVDAx:-13:12:51"); // 12.46 is stored as 12.5 and rounds half away from zero to 13, on every path
  });
});

describe("seal.ts refusals (spawned; each refuses before any network call)", () => {
  const seal = (...a: string[]) => spawnSync("npx", ["tsx", "scripts/seal.ts", ...a], { encoding: "utf8", timeout: 60_000 });
  it("refuses before the anchor (a block two weeks from now)", () => {
    const d = new Date(Date.now() + 14 * 86400_000);
    d.setUTCDate(d.getUTCDate() + ((7 - d.getUTCDay()) % 7));
    const sunday = d.toISOString().slice(0, 10);
    const r = seal("--block", isoWeekId(sunday), "--cluster", "devnet", "--dry-run");
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain(`the anchor ${sunday}T22:00:00Z has not passed`);
  });
  it("a live seal refuses --no-fetch, a non-numeric wait, and < 10 minutes on mainnet; --force-new is refused on mainnet", () => {
    expect(seal("--block", "2026-W49", "--cluster", "devnet", "--no-fetch").stderr).toMatch(/always fetches the inputs twice/);
    expect(seal("--block", "2026-W49", "--cluster", "devnet", "--stability-wait-min", "abc").stderr).toMatch(/must be a number of minutes/);
    expect(seal("--block", "2026-W49", "--cluster", "mainnet", "--stability-wait-min", "2").stderr).toMatch(/needs ≥ 10 minutes/);
    expect(seal("--block", "2026-W49", "--cluster", "mainnet", "--force-new").stderr).toMatch(/--force-new is refused on mainnet/);
  }, 60_000);
  it("refuses a replay on mainnet", () => {
    const r = seal("--block", "2026-W49", "--cluster", "mainnet", "--replay");
    expect(r.stderr).toMatch(/never sealed on mainnet/);
  });
  it("refuses --test-fetch without --dry-run", () => {
    expect(seal("--block", "2026-W49", "--cluster", "devnet", "--test-fetch").stderr).toMatch(/only runs with --dry-run/);
  });
  it("refuses after the last allowed seal (a past block, live mode)", () => {
    expect(seal("--block", "2026-W49", "--cluster", "devnet", "--dry-run").stderr).toMatch(/past the last allowed seal 2026-12-07T13:00:00Z/);
  });
});
