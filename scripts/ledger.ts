// Read every desk transaction from the chain (getSignaturesForAddress, paged) and classify the memos: desk calls, rule seals, outside
// seals; failed transactions flagged; late / later-information per RULE.md §5. Writes data/chain/ledger-<cluster>.json.
//   tsx scripts/ledger.ts --cluster devnet
import { writeFileSync, mkdirSync } from "node:fs";
import { Connection, PublicKey } from "@solana/web3.js";
import { loadRule } from "../lib/ruleConstants.ts";
import { loadDesk, readLedger, rpcUrl, type Cluster } from "../lib/chain.ts";
import { checkSeal, standings } from "../lib/score.ts";
import { weekendsThrough } from "../lib/calendar.ts";

const args = process.argv.slice(2);
const cluster = ((args.includes("--cluster") ? args[args.indexOf("--cluster") + 1] : "devnet") as Cluster);
const c = loadRule().constants;
const desk = loadDesk();
const addr = cluster === "mainnet" ? desk.mainnet : cluster === "devnet" ? desk.devnet : (desk.localnet ?? desk.devnet);
const rows = await readLedger(new Connection(rpcUrl(cluster), "confirmed"), new PublicKey(addr));
const out = rows.map((r) => {
  const p = r.parsed;
  let check = null;
  if (p && (p.kind === "call" || p.kind === "outside") && r.blockTime) {
    try { check = checkSeal(p, r.blockTime, weekendsThrough(p.blockId).at(-1)!, c.laterInformationMin); } catch { check = { accepted: false, why: "unknown block id" }; }
  }
  const blockId = p && (p.kind === "call" || p.kind === "outside") ? p.blockId : null;
  return { signature: r.signature, slot: r.slot, blockTimeUtc: r.blockTime ? new Date(r.blockTime * 1000).toISOString() : null, blockTime: r.blockTime, signer: r.signer, failed: r.err != null, kind: p?.kind ?? "no-wd1-memo", blockId, memo: r.memo, check };
});
const st = standings(out.map((r) => ({ ...r, accepted: !!r.check?.accepted })), addr);
for (const r of out) (r as any).standing = st.get(r.signature) ?? "not-counted";
const ledgerDir = cluster === "localnet" ? "data/rehearsal/chain" : "data/chain";
mkdirSync(ledgerDir, { recursive: true });
writeFileSync(`${ledgerDir}/ledger-${cluster}.json`, JSON.stringify({ cluster, desk: addr, readAtUtc: new Date().toISOString(), rows: out }, null, 1) + "\n");
for (const r of out) console.log(`${r.blockTimeUtc ?? "—"}  ${r.kind.padEnd(12)} ${String((r as any).standing).padEnd(11)} ${r.failed ? "FAILED " : ""}${r.signature.slice(0, 16)}…  ${(r.memo ?? "").slice(0, 80)}`);
console.log(`${out.length} transactions touching the ${cluster} desk ${addr}`);
