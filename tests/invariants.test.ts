// Protocol invariants 4 and 5, the RULE.md ↔ code binding, and the mainnet key guard.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir, homedir } from "node:os";
import { Keypair } from "@solana/web3.js";
import { loadRule, stitchParams } from "../lib/ruleConstants.ts";
import { DEFAULT_PARAMS } from "../lib/stitch.ts";
import { signerFor } from "../lib/chain.ts";

const rule = loadRule();
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe("RULE.md binds the code", () => {
  it("RULE.md is frozen: every ticker has a floor, measuredAt is set, the receipt hash matches the file", () => {
    expect(Object.values(rule.constants.floor.floorBps).every((v) => typeof v === "number" && v >= rule.constants.floor.minBps)).toBe(true);
    expect(rule.constants.floor.measuredAt).toMatch(/^2026-12-12T/);
    expect(JSON.parse(readFileSync("docs/receipts/rule-freeze.json", "utf8")).sha256).toBe(rule.sha256);
  });
  it("the stitcher's constants are RULE.md's (the 3-pool outlier minimum and the 24-hour level-shift medians are fixed in lib/stitch.ts)", () => {
    expect(stitchParams(rule.constants)).toEqual(DEFAULT_PARAMS);
    expect(rule.constants.pools.outlierMinPools).toBe(3);
    expect(rule.constants.levelShift.medianWindowHours).toBe(24);
    const src = readFileSync("lib/stitch.ts", "utf8");
    expect(src).toMatch(/prints\.length >= 3/);
    expect(src).toMatch(/24 \* HOUR/);
  });
});

describe("invariant 4: one implementation of the rule", () => {
  it("no script defines its own regression or quantile; seal goes through lib/callbuild → lib/rule", () => {
    for (const f of readdirSync("scripts").filter((x) => x.endsWith(".ts") && x !== "killtest.ts")) {
      expect(readFileSync(`scripts/${f}`, "utf8"), f).not.toMatch(/function (ols|wls|quantile|betaDark|runRule)/i);
    }
    expect(readFileSync("scripts/seal.ts", "utf8")).toMatch(/callFromSnapshot/);
    expect(readFileSync("lib/callbuild.ts", "utf8")).toMatch(/runRule\(/);
  });
});

describe("invariant 5: no key in the tree or the client bundle", () => {
  it("the CoinGecko key value appears in no tracked source file (and in .next/static once a web build exists)", () => {
    const envPath = join(homedir(), ".config", "coingecko", "coingecko.env");
    const key = process.env.COINGECKO_API_KEY ?? (existsSync(envPath) ? readFileSync(envPath, "utf8").match(/COINGECKO_API_KEY\s*=\s*"?([^"\n]+)/)?.[1]?.trim() : undefined);
    if (!key) return; // CI without a key: nothing to leak
    const roots = ["lib", "scripts", "tests", "docs", ".next/static"].filter(existsSync);
    const files = [...roots.flatMap(walk), "package.json", "RULE.md", "desk.json"].filter((f) => existsSync(f) && statSync(f).size < 5e6);
    for (const f of files) expect(readFileSync(f, "utf8").includes(key), f).toBe(false);
  });
  it("no secret-key array (64-byte keypair JSON) is in the tree", () => {
    for (const f of ["desk.json", ...walk("docs")]) expect(readFileSync(f, "utf8")).not.toMatch(/\[\s*\d{1,3}(\s*,\s*\d{1,3}){63}\s*\]/);
  });
});

describe("mainnet key guard (no auto-signing path)", () => {
  const dir = mkdtempSync(join(tmpdir(), "wd-"));
  const kp = Keypair.generate();
  const path = join(dir, "k.json");
  writeFileSync(path, JSON.stringify([...kp.secretKey]));
  const desk = { mainnet: kp.publicKey.toBase58(), devnet: Keypair.generate().publicKey.toBase58() };
  it("refuses without --confirm-mainnet, without --keypair, and with any key that is not the registered desk", () => {
    expect(() => signerFor("mainnet", { keypairPath: path, desk })).toThrow(/confirm-mainnet/);
    expect(() => signerFor("mainnet", { confirmMainnet: true, desk })).toThrow(/--keypair/);
    expect(() => signerFor("mainnet", { keypairPath: path, confirmMainnet: true, desk: { ...desk, mainnet: desk.devnet } })).toThrow(/not the registered desk/);
    expect(signerFor("mainnet", { keypairPath: path, confirmMainnet: true, desk }).publicKey.toBase58()).toBe(desk.mainnet);
  });
  it("the mainnet desk key is refused off mainnet, and devnet refuses a key that is not the devnet desk", () => {
    expect(() => signerFor("localnet", { keypairPath: path, desk })).toThrow(/never used off mainnet/);
    expect(() => signerFor("devnet", { keypairPath: path, desk })).toThrow(/not the registered devnet desk/);
  });
  it("desk.json holds public addresses only, and the devnet desk is not the shared ~/.config/solana/devnet.json key", () => {
    const d = JSON.parse(readFileSync("desk.json", "utf8"));
    expect(Object.keys(d).sort()).toEqual(["devnet", "mainnet", "note"]);
    expect(d.devnet).not.toBe("BbAaWzdcy9G7zPGw6omQPgV3t132f89iRcN4HfqWgTgA");
  });
});
