// Seal recovery: the pre-image check every finalise runs (fresh send or a recovered pending), and the one-run-per-block lock.
import { describe, expect, it, vi } from "vitest";
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import bs58 from "bs58";
import { buildWorld, synthRule } from "./helpers/synth.ts";
import { callFromSnapshot, toCallJson } from "../lib/callbuild.ts";
import { makeSnapshot, snapshotBytes } from "../lib/snapshot.ts";
import { isoWeekId } from "../lib/calendar.ts";
import { callSha256, canonical, deskMemo } from "../lib/canonical.ts";
import { preimageProblem, type PreimageInput } from "../lib/preimage.ts";
import { takeLock } from "../lib/lock.ts";
import { resolvePending, type Signed } from "../lib/chain.ts";

const rule = synthRule();
const world = buildWorld();
const last = world.weekends.at(-1)!;
const blockId = isoWeekId(last.sunday);
const snap = makeSnapshot(rule, blockId, last.A, world.pools, world.sol);
const bytes = snapshotBytes(snap);
const call = toCallJson(rule, callFromSnapshot(rule, snap).calls.at(-1)!, { builtAt: last.A + 600, cluster: "localnet", replay: true, inputsSha256: bytes.sha256, blockId });
const good: PreimageInput = {
  memo: deskMemo(call, rule.constants.memo.callPrefix), blockId, callSha: callSha256(call), inputsSha: bytes.sha256,
  callBytes: Buffer.from(canonical(call)), gzBytes: bytes.gz, signer: "DESK", expectedSigner: "DESK",
};

describe("preimageProblem: finalise refuses unless the files on disk are the memo's pre-images", () => {
  it("accepts the exact files the seal wrote", () => expect(preimageProblem(good)).toBeNull());
  it("refuses a call.json edited after signing (one digit)", () => {
    const edited = canonical({ ...call, ahat: (call.ahat ?? 0) + 1e-6 });
    expect(preimageProblem({ ...good, callBytes: Buffer.from(edited) })).toMatch(/call.json is not the memo's pre-image/);
  });
  it("refuses a call.json re-serialised with other whitespace (bytes, not values, are hashed)", () => {
    expect(preimageProblem({ ...good, callBytes: Buffer.from(JSON.stringify(JSON.parse(canonical(call)), null, 1)) })).toMatch(/pre-image/);
  });
  it("refuses a swapped inputs.json.gz", () => {
    expect(preimageProblem({ ...good, gzBytes: gzipSync(Buffer.from(bytes.json.replace(/1/, "2"))) })).toMatch(/inputs.json.gz is not the sealed input snapshot/);
  });
  it("refuses garbage or missing inputs", () => {
    expect(preimageProblem({ ...good, gzBytes: Buffer.from("not gzip") })).toMatch(/does not decompress/);
    expect(preimageProblem({ ...good, gzBytes: null })).toMatch(/inputs.json.gz is missing/);
    expect(preimageProblem({ ...good, callBytes: null })).toMatch(/call.json is missing/);
  });
  it("refuses a pending whose recorded inputs hash differs from the call's field", () => {
    expect(preimageProblem({ ...good, inputsSha: "f".repeat(64) })).toMatch(/inputsSha256 is not the sealed input snapshot/);
  });
  it("refuses another signer, another block, another hash", () => {
    expect(preimageProblem({ ...good, signer: "SOMEONE" })).toMatch(/another key/);
    expect(preimageProblem({ ...good, blockId: "2099-W01" })).toMatch(/memo is for/);
    expect(preimageProblem({ ...good, callSha: "0".repeat(64) })).toMatch(/memo sha256/);
    expect(preimageProblem({ ...good, memo: "wd1rule|" + "a".repeat(64) })).toMatch(/does not parse as a wd1 call/);
  });
});

describe("takeLock: one seal run per block at a time", () => {
  const dir = () => mkdtempSync(join(tmpdir(), "wd-lock-"));
  it("a second run is refused while the first holds the lock; release lets the next one in", () => {
    const f = join(dir(), "seal.lock");
    const release = takeLock(f, "2026-W50");
    expect(JSON.parse(readFileSync(f, "utf8")).pid).toBe(process.pid);
    expect(() => takeLock(f, "2026-W50")).toThrow(/another seal run for 2026-W50 is active/);
    release();
    expect(existsSync(f)).toBe(false);
    takeLock(f, "2026-W50")();
  });
  it("a lock left by a crashed run (pid no longer running) is cleared and reported", () => {
    const f = join(dir(), "seal.lock");
    const dead = spawnSync(process.execPath, ["-e", "process.exit(0)"]).pid!;
    writeFileSync(f, JSON.stringify({ pid: dead, startedUtc: "2026-12-13T22:15:00Z" }));
    const msgs: string[] = [];
    const release = takeLock(f, "2026-W50", (m) => msgs.push(m));
    expect(msgs[0]).toMatch(new RegExp(`stale lock from pid ${dead}`));
    release();
  });
  it("an unreadable lock is treated as held (fails closed)", () => {
    const f = join(dir(), "seal.lock");
    writeFileSync(f, "{");
    expect(() => takeLock(f, "2026-W50")).toThrow(/is active/);
  });
});

describe("resolvePending default: 'expired' waits 30 s between the two status reads", () => {
  it("does not settle before 30,000 ms have passed", async () => {
    vi.useFakeTimers();
    try {
      const conn = { getSignatureStatuses: async () => ({ value: [null] }), getBlockHeight: async () => 2000, getTransaction: async () => null } as any;
      const p: Signed = { signature: bs58.encode(Buffer.alloc(64, 9)), blockhash: "x", lastValidBlockHeight: 1000, memo: "", signer: "", cluster: "localnet", signedAtUtc: "" };
      let done = false;
      const r = resolvePending(conn, p).then((x) => { done = true; return x; });
      await vi.advanceTimersByTimeAsync(29_000);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1_500);
      expect((await r).state).toBe("expired");
    } finally { vi.useRealTimers(); }
  });
});
