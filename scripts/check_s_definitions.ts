// RULE.md §4 fits on S "as seen in the stitch truncated at A_w" (the next anchor or later); the scorer can only see the stitch truncated at
// O + (k + 1) h. The two can differ only when the transient gate's neighbour test changes the outcome candle. This counts how often they differ
// on the real primary series, and whether P(A) itself moves between the stitch at A and at the next anchor. Writes docs/receipts/s-definitions.json. Usage: tsx scripts/check_s_definitions.ts
import { writeFileSync } from "node:fs";
import { loadRule, stitchParams } from "../lib/ruleConstants.ts";
import { weekendsBetween, FIRST_SUNDAY } from "../lib/calendar.ts";
import { loadPools, makeProvider } from "../lib/rawstore.ts";
import { outcomeSide, rowAt } from "../lib/quality.ts";
import type { Ticker } from "../lib/tickers.ts";

const rule = loadRule();
const c = rule.constants;
const now = Math.floor(Date.now() / 1000);
const ws = weekendsBetween(FIRST_SUNDAY, new Date(now * 1000).toISOString().slice(0, 10)).filter((w) => w.A + 7 * 86400 <= now);
const raw = new Map((c.tickers as Ticker[]).map((t) => [t, loadPools(t)]));
const prov = makeProvider(raw, stitchParams(c));
let compared = 0, differ = 0, availabilityDiffers = 0, pADiffers = 0;
const examples: unknown[] = [];
for (const t of c.tickers as Ticker[]) {
  for (const w of ws) {
    const nextA = w.A + 7 * 86400;
    const pA = rowAt(prov(t, w.A), w.A, c.staleMaxMin)?.[1];
    if (!pA) continue;
    const pANext = rowAt(prov(t, nextA), w.A, c.staleMaxMin)?.[1];
    if (pANext !== pA) { pADiffers++; examples.push({ t, w: w.id, pAatA: pA, pAatNextA: pANext ?? null }); }
    const fit = outcomeSide(prov(t, nextA), w, c);
    const scored = outcomeSide((k) => prov(t, w.O + (k + 1) * 3600), w, c);
    if (fit.ok !== scored.ok) { availabilityDiffers++; examples.push({ t, w: w.id, fit: fit.reason, scored: scored.reason }); continue; }
    if (!fit.ok) continue;
    compared++;
    const a = 1e4 * Math.log(fit.pO! / pA), b = 1e4 * Math.log(scored.pO! / pA);
    if (Math.abs(a - b) > 1e-9 || fit.oUsed !== scored.oUsed) { differ++; examples.push({ t, w: w.id, fitS: a, scoredS: b }); }
  }
}
const out = { ranAtUtc: new Date().toISOString(), rule: rule.hash8, tickerWeekendsCompared: compared, sDiffers: differ, availabilityDiffers, pAWithA: "P(A) from the stitch at A vs at the next anchor", pADiffers, examples: examples.slice(0, 20) };
writeFileSync("docs/receipts/s-definitions.json", JSON.stringify(out, null, 1) + "\n");
console.log(out);
