// Freeze RULE.md v1: measure floor_k = max(minBps, noiseMultiple × median price noise) over the F and A hours (never O) of the weekends in
// the trailing `trailingDays` days, write the values into the Constants block and the floor table, print the rule sha256.
// No outcome (S) and no return is computed here. Refuses to run on an already frozen file.
// Usage: tsx scripts/freeze_rule.ts [--at 2026-12-12T03:00:00Z]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { parseRule, stitchParams } from "../lib/ruleConstants.ts";
import { weekendsBetween } from "../lib/calendar.ts";
import { stitch } from "../lib/stitch.ts";
import { loadPools } from "../lib/rawstore.ts";
import { rowAt } from "../lib/quality.ts";
import { median } from "../lib/stats.ts";
import type { Ticker } from "../lib/tickers.ts";

const args = process.argv.slice(2);
const atArg = args.includes("--at") ? args[args.indexOf("--at") + 1] : undefined;
const text = readFileSync("RULE.md", "utf8");
const rule = parseRule(text);
const c = rule.constants;
if (c.floor.measuredAt !== null || Object.values(c.floor.floorBps).some((v) => v !== null)) throw new Error("RULE.md is already frozen: a change is rule v2");

const at = Math.floor((atArg ? Date.parse(atArg) : Date.now()) / 1000 / 3600) * 3600;
const from = at - c.floor.trailingDays * 86400;
const weekends = weekendsBetween("2025-06-29", new Date(at * 1000).toISOString().slice(0, 10)).filter((w) => w.F >= from && w.A <= at);
const params = stitchParams(c);
const rows: { ticker: Ticker; hours: number; printed: number; medianNoiseBps: number; floorBps: number }[] = [];
for (const t of [...c.tickers, c.spareTicker]) {
  const s = stitch(loadPools(t), params, at);
  const noise: number[] = [];
  let hours = 0;
  for (const w of weekends) for (const ts of [w.F, w.A]) {
    const r = rowAt(s, ts, c.staleMaxMin);
    if (!r) continue;
    hours++;
    if (r[3] >= 0) noise.push(r[3]); // a carried (stale) hour has no noise reading
  }
  const med = median(noise);
  const floor = Math.round(Math.max(c.floor.minBps, c.floor.noiseMultiple * med) * 10) / 10;
  rows.push({ ticker: t, hours, printed: noise.length, medianNoiseBps: Math.round(med * 10) / 10, floorBps: floor });
}

const measuredAt = new Date(at * 1000).toISOString().replace(".000Z", "Z");
const floorObj = "{ " + rows.map((r) => `"${r.ticker}": ${r.floorBps.toFixed(1)}`).join(", ") + " }";
let out = text.replace(/"measuredAt": null/, `"measuredAt": "${measuredAt}"`).replace(/"floorBps": \{[^}]*\}/, `"floorBps": ${floorObj}`);
const table = [
  `Measured ${measuredAt} over the F and A hours of ${weekends.length} weekends (${weekends[0].id} to ${weekends.at(-1)!.id}), primary series,`,
  `stitched with the information cutoff at the measurement time. A carried (stale) hour has no noise reading and is skipped.`,
  "",
  "| Ticker | F/A hours priced | hours with a print | median noise (bps) | floor_k (bps) |",
  "|---|---|---|---|---|",
  ...rows.map((r) => `| ${r.ticker}${r.ticker === c.spareTicker ? " (spare)" : ""} | ${r.hours} | ${r.printed} | ${r.medianNoiseBps.toFixed(1)} | ${r.floorBps.toFixed(1)} |`),
].join("\n");
out = out.replace(/<!-- floors:start -->[\s\S]*<!-- floors:end -->/, `<!-- floors:start -->\n${table}\n<!-- floors:end -->`);
const frozen = parseRule(out);
if (Object.values(frozen.constants.floor.floorBps).some((v) => v === null)) throw new Error("a floor is missing");
writeFileSync("RULE.md", out);
mkdirSync("docs/receipts", { recursive: true });
const receipt = { rule: "RULE.md", version: frozen.constants.version, sha256: frozen.sha256, hash8: frozen.hash8, measuredAt, weekends: weekends.map((w) => w.id), floors: rows, frozenAt: new Date().toISOString() };
writeFileSync("docs/receipts/rule-freeze.json", JSON.stringify(receipt, null, 1) + "\n");
console.log(table);
console.log(`\nRULE.md sha256 ${frozen.sha256}`);
