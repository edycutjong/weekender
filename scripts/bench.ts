// Measured wall times a judge can reproduce (build-plan B1). Nothing here is estimated.
//   (a) the full backtest from the committed fixture, and that it reproduces data/backtest.json byte for byte
//   (b) verify_offline (no network)
//   (c) cold clone → install → build → first page time: clones THIS repo's committed HEAD into a fresh temp dir and times each step
// Output: docs/receipts/bench-<date>.json + .md (commit them). Port 3104 for the page timing, like every other local run in this repo.
//   tsx scripts/bench.ts [--skip-cold]
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir, cpus, platform, release } from "node:os";
import { join } from "node:path";

const skipCold = process.argv.includes("--skip-cold");
const PORT = 3104;
const sh = (cmd: string, args: string[], cwd = process.cwd(), env: NodeJS.ProcessEnv = process.env) => {
  const t0 = performance.now();
  const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { sec: +((performance.now() - t0) / 1000).toFixed(1), status: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
};
const tail = (s: string, n = 3) => s.trim().split("\n").slice(-n).join(" ; ").slice(0, 400);
const sha = (p: string) => spawnSync("shasum", ["-a", "256", p], { encoding: "utf8" }).stdout.split(" ")[0];

const res: Record<string, any> = {
  measuredAtUtc: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
  machine: `${cpus()[0]?.model ?? "cpu"} × ${cpus().length} · ${platform()} ${release()} · node ${process.version}`,
  gitHead: spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).stdout.trim(),
};

// (a) backtest
const before = sha("data/backtest.json");
const a = sh("npx", ["tsx", "scripts/backtest.ts"]);
res.backtest = { sec: a.sec, exit: a.status, reproducesCommittedFile: sha("data/backtest.json") === before, sha256: sha("data/backtest.json").slice(0, 16), tail: tail(a.out) };
console.log("backtest", res.backtest);

// (b) offline verify
const b = sh("npx", ["tsx", "scripts/verify_offline.ts"]);
res.verifyOffline = { sec: b.sec, exit: b.status, tail: tail(b.out, 2) };
console.log("verify_offline", res.verifyOffline);

// (c) cold clone → install → build → page time
if (!skipCold) {
  const dir = mkdtempSync(join(tmpdir(), "weekend-desk-cold-"));
  const repo = join(dir, "repo");
  const c0 = sh("git", ["clone", "--quiet", process.cwd(), repo]);
  const inst = sh("pnpm", ["install", "--frozen-lockfile"], repo);
  const build = sh("pnpm", ["build"], repo);
  const server = spawn("npx", ["next", "start", "-p", String(PORT)], { cwd: repo, stdio: "ignore", env: { ...process.env, PORT: String(PORT) } });
  const times: Record<string, number> = {};
  const t0 = performance.now();
  let ready = 0;
  for (let i = 0; i < 60 && !ready; i++) {
    try { const r = await fetch(`http://localhost:${PORT}/`); if (r.ok) ready = +((performance.now() - t0) / 1000).toFixed(1); } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  for (const p of ["/", "/weekends", "/method", "/ledger", "/seal", "/me"]) {
    const t = performance.now();
    const r = await fetch(`http://localhost:${PORT}${p}`).catch(() => null);
    if (r) await r.text();
    times[p] = r?.ok ? +((performance.now() - t) / 1000).toFixed(2) : -1;
  }
  server.kill();
  res.coldClone = { cloneSec: c0.sec, installSec: inst.sec, installExit: inst.status, buildSec: build.sec, buildExit: build.status, serverReadySec: ready, pageSecFirstRequest: times,
    totalCloneToFirstPageSec: +(c0.sec + inst.sec + build.sec + ready).toFixed(1), note: "no API key and no data/raw: the zero-config path (committed fixtures + the chain). The pnpm content store on this machine was warm, so the install time is a lower bound for a first-ever install." };
  console.log("cold clone", res.coldClone);
  rmSync(dir, { recursive: true, force: true });
}

mkdirSync("docs/receipts", { recursive: true });
const stamp = res.measuredAtUtc.slice(0, 10);
writeFileSync(`docs/receipts/bench-${stamp}.json`, JSON.stringify(res, null, 1) + "\n");
const md = [
  `# Bench — ${res.measuredAtUtc}`, "", `Machine: ${res.machine} · commit ${res.gitHead}. Reproduce: \`pnpm bench\`.`, "",
  "| Step | Wall time | Result |", "|---|---|---|",
  `| Backtest from the committed fixture (\`pnpm backtest\`) | ${res.backtest.sec} s | exit ${res.backtest.exit}; reproduces \`data/backtest.json\` byte for byte: ${res.backtest.reproducesCommittedFile} |`,
  `| \`pnpm verify\` (no network) | ${res.verifyOffline.sec} s | exit ${res.verifyOffline.exit}; ${res.verifyOffline.tail} |`,
  ...(res.coldClone ? [
    `| Cold \`git clone\` | ${res.coldClone.cloneSec} s | |`,
    `| \`pnpm install --frozen-lockfile\` | ${res.coldClone.installSec} s | exit ${res.coldClone.installExit} |`,
    `| \`pnpm build\` | ${res.coldClone.buildSec} s | exit ${res.coldClone.buildExit} |`,
    `| \`next start\` → first response | ${res.coldClone.serverReadySec} s | |`,
    `| **Clone → first page, total** | **${res.coldClone.totalCloneToFirstPageSec} s** | ${res.coldClone.note} |`,
    `| First request per page (s) | | ${Object.entries(res.coldClone.pageSecFirstRequest).map(([p, s]) => `${p} ${s}`).join(" · ")} |`] : []),
  "", "Nothing here is an estimate: the JSON beside this file is the script's own output.", ""].join("\n");
writeFileSync(`docs/receipts/bench-${stamp}.md`, md);
console.log(`wrote docs/receipts/bench-${stamp}.{json,md}`);
void readFileSync;
