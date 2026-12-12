<p align="center">
  <img src="docs/assets/readme-hero-animated.svg" alt="Weekend Desk — Sealed in blue from Sunday's 22:00 UTC anchor. After Monday's bell, the score is stamped and the trace turns red. (Replay of 2026-W47 NVDAx by the frozen rule.)" width="100%">
</p>

# Weekend Desk

A public, on-chain-sealed call for Monday's NYSE open, computed from weekend trading of tokenized stocks (xStocks on Solana), scored after the bell.
Data by CoinGecko API.

Work in progress. Run: `pnpm install`, then `pnpm spike` (needs `COINGECKO_API_KEY`).

## 🏗️ Architecture

<p align="center">
  <a href="docs/architecture.png"><img src="docs/architecture.png" alt="Weekend Desk architecture, as built: sealed before the bell, scored by reading it back. A to-scale band of real CoinGecko hourly closes for six xStocks (weekend 2026-W49, rebased to zero at Sunday's 22:00 UTC anchor close) shows what the rule may read and what traded after it, in hindsight; below it, the call and its hash must land in one Solana memo before Monday's 09:30 New York bell (the 2026-W50 mainnet memo is drawn as not yet sealed), and the scorer reads the call back from that memo." width="100%"></a>
</p>

Drawn from the code at commit `9a18fab`. Source: [`docs/architecture.html`](docs/architecture.html) (open it in a browser). The price lines in the CoinGecko band are real: hourly closes from the committed backtest fixture (`data/fixtures/backtest/inputs.json.gz`, 2026-W49), each rebased to zero at its own anchor close, with time to scale. They are single-pool closes (the largest pool per ticker), not the rule's volume-weighted price, and the vertical scale is shared and unlabelled. Every mono label names a file, function or literal that exists in this repo, and [`tests/architecture.test.ts`](tests/architecture.test.ts) checks each one (existence, not meaning), so a rename breaks the test instead of silently leaving the diagram wrong. The mainnet memo for 2026-W50 is not sealed yet, so its ticket shows only the fields fixed in advance and leaves the call and hash blank.
