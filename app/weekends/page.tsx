import type { Metadata } from "next";
import Link from "next/link";
import Replay from "../../web/Replay";
import { bt, web } from "../../web/data";

export const metadata: Metadata = { title: "Weekends — replay every evaluated weekend", description: "Scrub through every weekend the frozen rule evaluated: the trace, the SOL-explained part, the call and the Monday outcome. Data by CoinGecko API." };

export default async function WeekendsPage({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const { w } = await searchParams;
  return (
    <>
      <section className="hero" style={{ paddingBottom: 0 }}>
        <p className="eyebrow">{web.weekends.length} evaluated weekends · {web.weekends[0].id} → {web.weekends.at(-1)!.id} · rule v1 {bt.ruleHash.slice(0, 8)}</p>
        <h1 style={{ fontSize: "clamp(40px, 5vw, 64px)" }}>Every weekend, read by the same rule</h1>
        <p className="hero-sub">Pick a weekend, or let the rule pick the two that hurt or flatter it most. The pens, the SOL-explained ghost, the call and the open are the frozen rule&apos;s own numbers. <Link href="/method">How the numbers are made →</Link></p>
      </section>
      <Replay data={{ weekends: web.weekends, tickers: web.tickers, featured: web.featured, pools: web.pools }} initial={w} exclusions={bt.exclusions.perTicker} />
    </>
  );
}
