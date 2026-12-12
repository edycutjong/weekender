import type { Metadata } from "next";
import Link from "next/link";
import Me from "../../web/Me";
import example from "../../data/web/example-wallet.json";

export const metadata: Metadata = { title: "My exposure — the desk's call priced on your xStocks", description: "Paste a Solana address: its xStock holdings (CoinGecko wallet balances) and the dollar band the desk's call implies for them." };

export default function MePage() {
  return (
    <>
      <section className="hero" style={{ paddingBottom: 0 }}>
        <p className="eyebrow">CoinGecko wallet balances · the same call, in dollars</p>
        <h1 style={{ fontSize: "clamp(40px, 5vw, 64px)" }}>What the call means for your holdings</h1>
        <p className="hero-sub">The desk&apos;s call is a band in basis points. Paste an address and see it as dollars on the xStocks that wallet actually holds. Read-only: no connection, no signature. The call comes from the <Link href="/">front page</Link>.</p>
      </section>
      <section className="sheet" style={{ marginTop: 24 }}>
        <Me example={example.wallet_address} />
      </section>
    </>
  );
}
