// Copy the byte-exact files the browser hashes into public/raw/ (gitignored; rebuilt on every `pnpm build` / `pnpm dev`).
// The in-browser verifier fetches these bytes and recomputes sha256 with crypto.subtle against the memos on chain.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";

mkdirSync("public/raw/calls", { recursive: true });
const copies: [string, string][] = [
  ["RULE.md", "public/raw/RULE.md"],
  ["data/backtest.json", "public/raw/backtest.json"],
  ["data/kappa-inputs.csv", "public/raw/kappa-inputs.csv"],
];
for (const d of existsSync("data/rehearsal") ? readdirSync("data/rehearsal") : [])
  if (d.startsWith("devnet-") && existsSync(`data/rehearsal/${d}/call.json`)) copies.push([`data/rehearsal/${d}/call.json`, `public/raw/calls/${d}.call.json`]);
for (const f of existsSync("data/calls") ? readdirSync("data/calls") : [])
  if (/^\d{4}-W\d{2}\.call\.json$/.test(f)) copies.push([`data/calls/${f}`, `public/raw/calls/mainnet-${f}`]);
for (const [a, b] of copies) copyFileSync(a, b);
console.log(`public/raw: ${copies.length} byte-exact files`);
