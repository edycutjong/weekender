<p align="center">
  <img src="docs/assets/readme-hero-animated.svg" alt="Weekend Desk — Sealed in blue from Sunday's 22:00 UTC anchor. After Monday's bell, the score is stamped and the trace turns red. (Replay of 2026-W47 NVDAx by the frozen rule.)" width="100%">
</p>

# Weekend Desk

A public, on-chain-sealed call for Monday's NYSE open, computed from weekend trading of tokenized stocks (xStocks on Solana), scored after the bell.
Data by CoinGecko API.

Work in progress. Run: `pnpm install`, then `pnpm spike` (needs `COINGECKO_API_KEY`).

## 🏗️ Architecture

<p align="center">
  <a href="docs/architecture.png"><img src="docs/architecture.png" alt="Weekend Desk architecture, as built: CoinGecko Pro API candles feed one rule implementation that only sees rows ending by Sunday's 22:00 UTC anchor; the call is hashed and sealed in one Solana memo before Monday's bell, scored after it by reading the memo back from the chain, and anyone can re-hash the published files against the memo in a browser." width="100%"></a>
</p>

Drawn from the code at commit `9a18fab`. Source: [`docs/architecture.html`](docs/architecture.html) (open it in a browser). Every file, function and number on it is resolved against this repo by [`tests/architecture.test.ts`](tests/architecture.test.ts), so a rename breaks the test instead of leaving the diagram wrong.
