<p align="center">
  <img src="docs/assets/readme-hero-animated.svg" alt="Weekend Desk — Sealed in blue from Sunday's 22:00 UTC anchor. After Monday's bell, the score is stamped and the trace turns red. (Replay of 2026-W47 NVDAx by the frozen rule.)" width="100%">
</p>

# Weekend Desk

A public, on-chain-sealed call for Monday's NYSE open, computed from weekend trading of tokenized stocks (xStocks on Solana), scored after the bell.
Data by CoinGecko API.

Work in progress. Run: `pnpm install`, then `pnpm spike` (needs `COINGECKO_API_KEY`).

## 🏗️ Architecture

<p align="center">
  <a href="docs/architecture.png"><img src="docs/architecture.png" alt="Weekend Desk architecture, as built. Three time columns split by two clock lines, Sunday 22:00 UTC anchor and Monday 09:30 New York bell. CoinGecko Pro API candles feed one frozen rule that reads rows ending by the anchor only; the call must be hashed and sealed in one Solana memo before the bell (the mainnet memo is drawn as not yet sealed); after the outcome hour the scorer reads the call back from the memo and never recomputes it; anyone can re-hash the published files against the memo in a browser." width="100%"></a>
</p>

Drawn from the code at commit `9a18fab`. Source: [`docs/architecture.html`](docs/architecture.html) (open it in a browser). Every mono label on it names a file, function or literal that exists in this repo, and [`tests/architecture.test.ts`](tests/architecture.test.ts) checks each one (existence, not meaning), so a rename breaks the test instead of silently leaving the diagram wrong. The mainnet memo for 2026-W50 is not sealed yet, so its ticket shows only the fields fixed in advance and leaves the call and hash blank.
