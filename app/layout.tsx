import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Big_Shoulders, IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import Nav from "../web/Nav";
import { RULE_HASH8, upcomingBlock, rollOf, web } from "../web/data";
import "./globals.css";

// Big Shoulders (Google's merged family: the Display cut is its high optical size, picked by font-optical-sizing at display sizes)
const display = Big_Shoulders({ subsets: ["latin"], variable: "--font-display", axes: ["opsz"], display: "swap", adjustFontFallback: false });
const body = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-data", display: "swap" });

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://weekender.edycu.dev";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: "Weekend Desk — Monday's open, called from weekend xStock trading and scored after the bell", template: "%s · Weekend Desk" },
  description: "Tokenized stocks trade all weekend while the NYSE is shut. Weekend Desk splits each weekend's xStock move into a SOL-explained part and the rest, seals a call for Monday's open on Solana before the bell, and scores it after. Data by CoinGecko API.",
  openGraph: { type: "website", siteName: "Weekend Desk", images: [{ url: "/api/og/latest", width: 1200, height: 630, alt: "Weekend Desk share card: the latest weekend's biggest xStock move while the NYSE was shut, split into the SOL-explained part and the rest, and the chart-recorder trace through Monday's open" }] },
  twitter: { card: "summary_large_image", images: [{ url: "/api/og/latest", alt: "Weekend Desk share card: the latest weekend's biggest xStock move while the NYSE was shut, split into the SOL-explained part and the rest, and the chart-recorder trace through Monday's open" }] },
};
export const viewport: Viewport = { themeColor: "#E3EAEB", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const block = upcomingBlock();
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body>
        <a href="#main" className="sr-only">Skip to content</a>
        <div className="margin">
          <div className="wrap">
            <span>CHART {block} · ROLL {rollOf(block)} · RULE v1 {RULE_HASH8}</span>
            <span className="attr">Data by <a href="https://www.coingecko.com/en/api" rel="noopener">CoinGecko API</a></span>
          </div>
        </div>
        <header className="masthead">
          <div className="wrap">
            <Link href="/" className="brand"><span className="brand-mark">Weekend Desk</span><span className="brand-sub">the weekend move, read 30 min after the open</span></Link>
            <Nav />
          </div>
        </header>
        <main id="main" className="wrap">{children}</main>
        <footer className="foot">
          <div className="wrap">
            <div>
              <h3>Data by CoinGecko API</h3>
              <p>Hourly pool OHLCV for every xStock pool on Solana, SOL/USD and each xStock&apos;s own CoinGecko price. Fixture cut {web.fixtureCutAtUtc.slice(0, 10)}; no key is needed to read this site.</p>
            </div>
            <div>
              <h3>What is measured</h3>
              <p>The xStock pool-aggregate repricing between Sunday 22:00 UTC and the first clean hour ≥ 30 min after Monday&apos;s US cash open. It is not the NYSE print, and CME futures reopen inside that window.</p>
            </div>
            <div>
              <h3>Not advice</h3>
              <p>A pre-registered statistic with a public record. &ldquo;SOL-explained&rdquo; is a regression share, not causation. Read the <Link href="/method">method</Link>.</p>
            </div>
            <div>
              <h3>For judges</h3>
              <p><Link href="/judge">The judge&apos;s guide</Link>: a 60-second check, each criterion mapped to evidence. <Link href="/pitch">The pitch deck</Link>, eleven sheets. <a href="https://github.com/edycutjong/weekender" rel="noopener">Source on GitHub</a>.</p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
