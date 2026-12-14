// Submission readiness gate: every check is a command with a yes/no answer; exit 1 on any FAIL. Run from build/ (the repo root).
//   tsx scripts/check_submission_readiness.ts [--live https://weekender.edycu.dev] [--links ../submission/links.md] [--video path/to/demo.mp4]
// Checks: judge docs exist and carry no placeholders · README links a MAINNET transaction (not only devnet) · "Data by CoinGecko API" on the
// README and in the page shell · no key-shaped string in any tracked file · .env.example present and empty · 2–4 README images · demo video ≤ 3:00
// (ffprobe) and a hosted video URL · no hard-coded N / ticker count that disagrees with data/backtest.json · no workflow-internal strings in judge
// copy · tracked-file names are judge-safe · the live URL answers on every route.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (k: string) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
const live = opt("--live");
const linksPath = opt("--links") ?? "../submission/links.md";
const videoPath = opt("--video");
type Row = { check: string; verdict: "PASS" | "FAIL" | "SKIP"; detail: string };
const rows: Row[] = [];
const add = (check: string, ok: boolean | null, detail: string) => rows.push({ check, verdict: ok === null ? "SKIP" : ok ? "PASS" : "FAIL", detail });
const read = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : null);
const tracked = spawnSync("git", ["ls-files"], { encoding: "utf8" }).stdout.split("\n").filter(Boolean);
const SELF = "scripts/check_submission_readiness.ts";

// 1. judge-facing docs exist and have no placeholders
const DOCS = ["README.md", "DEMO.md", "ARCHITECTURE.md", "RULE.md"];
const present = DOCS.filter((d) => existsSync(d));
add("judge docs exist", present.length === DOCS.length, present.length === DOCS.length ? DOCS.join(", ") : `missing: ${DOCS.filter((d) => !existsSync(d)).join(", ")}`);
const judgeFiles = [...present, ...tracked.filter((f) => /^docs\/.*\.md$/.test(f))];
const PLACEHOLDER_WORDS = /\b(TODO|TBD|FIXME|XXX|lorem ipsum|PLACEHOLDER|coming soon)\b/i;
const PLACEHOLDER_SHAPES = /<[A-Z][A-Z_ ]{3,}>|\[\[[^\]]+\]\]|\{\{[^}]+\}\}/; // case-sensitive: `<weekend id>` in a memo format is not a placeholder
const ph = judgeFiles.flatMap((f) => (f === "RULE.md" ? (read(f) ?? "").replace(/HUMAN-TODO \d+/g, "pre-registered choice") : (read(f) ?? "")).split("\n").map((l, i) => ({ f, i, l })).filter((x) => PLACEHOLDER_WORDS.test(x.l) || PLACEHOLDER_SHAPES.test(x.l)).map((x) => `${x.f}:${x.i + 1}`));
add("no placeholder fields", ph.length === 0, ph.length ? ph.slice(0, 6).join(", ") : `${judgeFiles.length} files scanned`);

// 2. README links a mainnet transaction
const readme = read("README.md") ?? "";
const txLinks = [...readme.matchAll(/explorer\.solana\.com\/tx\/[1-9A-HJ-NP-Za-km-z]{60,}[^\s)"']*/g)].map((m) => m[0]);
const mainnet = txLinks.filter((l) => !/cluster=devnet|cluster=custom/.test(l));
add("README links a mainnet transaction (not only devnet)", mainnet.length > 0, `${mainnet.length} mainnet · ${txLinks.length - mainnet.length} devnet transaction links`);

// 3. CoinGecko attribution
add('"Data by CoinGecko API" in README', /Data by \[?CoinGecko API/i.test(readme), "README.md");
const shell = read("app/layout.tsx") ?? "";
add('"Data by CoinGecko API" in the page shell (every page)', /Data by[^\n]{0,80}CoinGecko API/i.test(shell), "app/layout.tsx");

// 4. no key-shaped strings in tracked files
const KEYS: [string, RegExp][] = [
  ["CoinGecko key (CG-…)", /\bCG-[A-Za-z0-9]{20,}\b/],
  ["secret-key byte array", /\[\s*(\d{1,3}\s*,\s*){63,}\d{1,3}\s*\]/],
  ["assignment of a long secret", /(api[_-]?key|secret|token|private[_-]?key)["']?\s*[:=]\s*["'][A-Za-z0-9_\-/+]{28,}["']/i],
  ["PEM block", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
const keyHits: string[] = [];
for (const f of tracked) {
  if (f === SELF || /\.(png|jpe?g|gif|mp4|gz|woff2?|ico|lock)$|pnpm-lock/.test(f)) continue;
  let s: string; try { const buf = readFileSync(f); if (buf.length > 3_000_000) continue; s = buf.toString("utf8"); } catch { continue; }
  for (const [name, re] of KEYS) if (re.test(s)) keyHits.push(`${f} (${name})`);
}
add("no key-shaped string in any tracked file", keyHits.length === 0, keyHits.length ? keyHits.slice(0, 5).join("; ") : `${tracked.length} tracked files scanned`);

// 5. .env.example
const env = read(".env.example");
add(".env.example present, names the variables, holds no secret", !!env && /^COINGECKO_API_KEY=\s*$/m.test(env) && /^SOLANA_RPC_URL=/m.test(env) && !/^[A-Z_]*(KEY|SECRET|TOKEN)[A-Z_]*=[^~/\s]\S{15,}/m.test(env), env ? "COINGECKO_API_KEY= is empty; SOLANA_RPC_URL named" : "missing");
add(".env is not tracked", !tracked.some((f) => /(^|\/)\.env(\.local)?$/.test(f)), "git ls-files");

// 6. README images: 2–4
const imgs = new Set([...readme.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => m[1]).concat([...readme.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1])));
for (const u of [...imgs]) if (!/(docs\/screenshots\/|\.gif$)/.test(u)) imgs.delete(u); // only real screenshots / GIFs count: badges, icon, hero and the architecture diagram are not screenshots
add("README shows 2–4 screenshots/GIFs", imgs.size >= 2 && imgs.size <= 4, `${imgs.size} images`);
const missingImgs = [...imgs].filter((i) => !/^https?:/.test(i) && !existsSync(i.replace(/^\.\//, "")));
add("every local README image exists", missingImgs.length === 0, missingImgs.join(", ") || "ok");

// 7. demo video: length and hosted URL
const links = read(linksPath);
const videoLine = links?.match(/^\s*[-*]?\s*video:\s*(\S+)/im)?.[1] ?? null;
add("hosted demo-video URL recorded (YouTube / Loom / X)", links === null ? null : !!videoLine && /^https?:\/\/(www\.)?(youtube\.com|youtu\.be|loom\.com|x\.com|twitter\.com)\//.test(videoLine), links === null ? `no ${linksPath} here (kitchen file; run from the project's build/)` : videoLine ?? "no `video:` line");
if (videoPath) {
  const p = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", videoPath], { encoding: "utf8" });
  const dur = Number(p.stdout.trim());
  add("demo video ≤ 3:00 (ffprobe)", Number.isFinite(dur) ? dur <= 180 : false, Number.isFinite(dur) ? `${dur.toFixed(1)} s` : `ffprobe failed: ${p.stderr.trim().slice(0, 80)}`);
} else add("demo video ≤ 3:00 (ffprobe)", null, "no --video path given");

// 8. N and ticker count in judge copy must be the measured ones
const bt = existsSync("data/backtest.json") ? JSON.parse(readFileSync("data/backtest.json", "utf8")) : null;
const OKN = new Set<number>([bt?.weekends?.evaluated, bt?.weekends?.count].filter((x) => typeof x === "number"));
const N: number | null = bt?.weekends?.evaluated ?? null;
const webJson = existsSync("data/web/weekends.json") ? JSON.parse(readFileSync("data/web/weekends.json", "utf8")) : null;
const nT: number | null = webJson?.tickers?.length ?? null;
const narrative = present.filter((f) => f !== "RULE.md").map((f) => [f, read(f) ?? ""] as const); // prose a judge reads; receipts quote thresholds ("≥ 5 tickers") and are not checked for counts
const copy = [...present.filter((f) => f !== "RULE.md"), ...tracked.filter((f) => /^docs\/.*\.md$/.test(f))].map((f) => [f, read(f) ?? ""] as const);
const bad: string[] = [];
for (const [f, s] of narrative) {
  for (const m of s.matchAll(/\b(\d{2,3})\s+(?:evaluated\s+|evaluable\s+|completed\s+)?weekends\b/gi)) if (N !== null && !OKN.has(Number(m[1]))) bad.push(`${f}: "${m[0]}" (data says ${[...OKN].join(" evaluated/total ")})`);
  for (const m of s.matchAll(/\b(\d+|six|seven)\s+(?:xStock\s+)?tickers\b/gi)) {
    const v = ({ six: 6, seven: 7 } as Record<string, number>)[m[1].toLowerCase()] ?? Number(m[1]);
    if (nT !== null && v !== nT) bad.push(`${f}: "${m[0]}" (data says ${nT})`);
  }
}
add("hard-coded N / ticker count agrees with data/backtest.json", N === null && nT === null ? null : bad.length === 0, N === null && nT === null ? "could not read N from data/backtest.json" : bad.length ? bad.slice(0, 4).join("; ") : `N ${N} · tickers ${nT}`);

// 9. no workflow-internal strings in judge copy; judge-safe tracked names
const INTERNAL: [string, RegExp][] = [
  ["kitchen CLI", /\bhack (set|go|check|start)\b/i], ["design census", /design census/i], ["internal runbook", /\b(HUMAN-TODO|autopilot|LESSONS\.md|specs\/progress|build-plan|production-plan)\b/i],
  ["internal tools", /\b(qa-mechanical|qa-judgment|evidence-reviewer|graphify|impeccable|hclaude|claude code|a2a)\b/i], ["portfolio talk", /\b(sibling entr|other entries|portfolio midpoint|kill rule)\b/i],
];
const leaks: string[] = [];
// RULE.md is frozen and hash-bound: its "HUMAN-TODO 17/20" labels (ids of the two pre-registered choices) cannot change without a new rule version, so only those are exempt.
for (const [f, s0] of [...copy, ["RULE.md", read("RULE.md") ?? ""] as const]) { const s = f === "RULE.md" ? s0.replace(/HUMAN-TODO \d+/g, "") : s0; for (const [name, re] of INTERNAL) { const m = s.match(re); if (m) leaks.push(`${f}: ${name} "${m[0]}"`); } }
add("no workflow-internal strings in judge copy", leaks.length === 0, leaks.slice(0, 5).join("; ") || `${copy.length + 1} files scanned`);
const badNames = tracked.filter((f) => f !== SELF && /(^|\/)(CLAUDE|AGENTS)\.md$|(^|\/)\.claude(\/|$)|\.entire|progress\.md$|predict|radar|\.pem$/i.test(f));
add("tracked file names are judge-safe", badNames.length === 0, badNames.slice(0, 5).join(", ") || "ok");
const gl = spawnSync("gitleaks", ["detect", "--source", ".", "--log-opts=--all", "--no-banner"], { encoding: "utf8" });
add("gitleaks over the whole history", gl.error ? null : gl.status === 0, gl.error ? "gitleaks not installed" : gl.status === 0 ? "no leaks" : (gl.stderr + gl.stdout).trim().split("\n").slice(-2).join(" "));

// 10. the live URL answers
if (live) {
  const routes = ["/", "/weekends", "/method", "/ledger", "/seal", "/me", "/api/health", "/api/call/latest", "/raw/RULE.md"];
  const bads: string[] = [];
  for (const r of routes) { const resp = await fetch(live.replace(/\/$/, "") + r).catch(() => null); if (!resp?.ok) bads.push(`${r} ${resp?.status ?? "no response"}`); }
  add(`live URL answers on ${routes.length} routes`, bads.length === 0, bads.join(", ") || live);
  const home = await fetch(live).then((r) => r.text()).catch(() => "");
  add("live page shows the CoinGecko attribution", /Data by/i.test(home) && /CoinGecko API/i.test(home), live);
} else add("live URL answers", null, "no --live url given");

const w = Math.max(...rows.map((r) => r.check.length));
for (const r of rows) console.log(`${r.verdict.padEnd(4)}  ${r.check.padEnd(w)}  ${r.detail}`);
const fails = rows.filter((r) => r.verdict === "FAIL").length;
console.log(`\n${rows.filter((r) => r.verdict === "PASS").length} pass · ${fails} fail · ${rows.filter((r) => r.verdict === "SKIP").length} skipped`);
process.exit(fails ? 1 : 0);
void readdirSync; void join;
