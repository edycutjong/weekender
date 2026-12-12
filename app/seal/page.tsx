import type { Metadata } from "next";
import Link from "next/link";
import SealMine from "../../web/SealMine";
import { ledger } from "../../web/ledger";
import { upcomingBlock } from "../../web/data";

export const metadata: Metadata = { title: "Seal mine — seal your own call for Monday's open", description: "Pick up, flat or down per xStock, sign one Memo transaction from your own wallet, and be scored after the bell by the same yardstick as the desk." };
export const revalidate = 30;

export default async function SealPage({ searchParams }: { searchParams: Promise<{ cluster?: string }> }) {
  const { cluster: c } = await searchParams;
  const cluster = c === "devnet" ? "devnet" : "mainnet";
  const block = upcomingBlock();
  const { rows } = await ledger();
  const mine = rows.filter((r) => r.cluster === cluster && r.kind === "outside" && r.blockId === block && r.signer);
  const wallets = new Set(mine.map((r) => r.signer));
  return (
    <>
      <section className="hero" style={{ paddingBottom: 0 }}>
        <p className="eyebrow">{block} · one Memo transaction · your wallet signs, we never see a key</p>
        <h1 style={{ fontSize: "clamp(40px, 5vw, 64px)" }}>Seal your own call</h1>
        <p className="hero-sub">The desk seals one call per weekend. You can seal yours beside it: up, flat or down on any of the six tickers, before the bell. After the open it is scored by exactly the desk&apos;s yardstick (the sign of the weekend move; flat inside the noise floor), and it sits on the <Link href="/ledger">public ledger</Link> next to the desk&apos;s.</p>
        <p className="caption">{cluster === "devnet" ? "Devnet rehearsal: free test coins, scored as a rehearsal." : <>Mainnet. Want to try it free first? <Link href="/seal?cluster=devnet">Rehearse on devnet</Link>.</>} Reader seals for {block} on {cluster}, read from the chain just now: <b className="data">{mine.length}</b> from <b className="data">{wallets.size}</b> wallet{wallets.size === 1 ? "" : "s"}.</p>
      </section>
      <section className="sheet" style={{ marginTop: 24 }}>
        <SealMine cluster={cluster} />
      </section>
    </>
  );
}
