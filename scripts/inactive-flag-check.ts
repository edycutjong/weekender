// K1 sub-check: is a dead pool listed by /tokens/{mint}/pools WITHOUT include_inactive_source=true?
// QQQx pools 85XzQ4Ka… (last candle 2026-04-03) and DePGSswu… (last candle 2025-08-06) sit at positions 211 and 1167 of the flagged list.
import { writeFileSync, readFileSync } from "node:fs";
import { CoinGecko } from "../lib/cg.ts";
const cg = new CoinGecko({ rpm: 300 });
const mint = "Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ";
const list = JSON.parse(readFileSync("data/raw/pools/QQQx-list.json", "utf8")) as { addr: string }[];
const targets = ["85XzQ4Ka", "DePGSswu"].map((p) => list.find((x) => x.addr.startsWith(p))!.addr);
const out: any = { ranAt: new Date().toISOString(), ticker: "QQQx", targets: {} };
for (const [addr, pages] of [[targets[0], [10, 11, 12]], [targets[1], [58, 59, 60]]] as [string, number[]][]) {
  const found: Record<number, boolean> = {};
  for (const page of pages) {
    const r = await cg.get(`/onchain/networks/solana/tokens/${mint}/pools`, { page, sort: "h24_volume_usd_liquidity_desc" });
    found[page] = (r.data ?? []).some((d: any) => d.attributes.address === addr);
  }
  out.targets[addr] = { pagesSearchedWithoutFlag: pages, listedWithoutFlag: Object.values(found).some(Boolean), byPage: found };
}
writeFileSync("docs/receipts/inactive-flag-check.json", JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
