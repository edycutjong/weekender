<p align="center">
  <img src="docs/assets/readme-hero-animated.svg" alt="Weekend Desk: the chart roll for 2026-W47 NVDAx, replayed by the frozen rule v1, not on chain. A steel-blue pen draws the weekend while the NYSE is shut, the call is fixed at Sunday's 22:00 UTC anchor, and after Monday's bell the pen runs vermilion to the open, stamped WRONG WAY · OUT OF BAND." width="100%">
</p>

# Weekend Desk

A public call for Monday's NYSE open, built to be sealed on Solana before the bell, computed from weekend trading of tokenized stocks (xStocks on Solana), scored after the bell.
Data by CoinGecko API.

Work in progress. Run: `pnpm install`, then `pnpm spike` (needs `COINGECKO_API_KEY`).

## 🎬 See it

<p align="center">
  <a href="https://weekend-desk.vercel.app/weekends?w=2026-W47"><img src="docs/broll.gif" alt="The live /weekends page replaying 2026-W47 at its own replay speed (the weekend's 68 hours in 2.6 seconds): two of the six pens (SPYx, QQQx) draw the weekend in steel blue while the NYSE is shut, pass the anchor where the call is fixed, and turn vermilion for the hour of Monday's bell; each lane then shows its call, its band and the open 30 minutes after the bell, both stamped WRONG WAY · OUT OF BAND." width="100%"></a>
</p>

A real capture of the live site, played at the page's own replay speed (the weekend's 68 hours in 2.6 s, no speed-up added): [`/weekends?w=2026-W47`](https://weekend-desk.vercel.app/weekends?w=2026-W47), two of its six lanes (SPYx, QQQx). That weekend is the one the page's own "Largest model error" chip points to, picked by the rule, not by hand. It is a replay by the frozen rule v1 (not sealed at the time), and every call on it went the wrong way.

## 🏗️ Architecture

<p align="center">
  <a href="docs/architecture.png"><img src="docs/architecture.png" alt="Weekend Desk architecture, as built: sealed before the bell, scored by reading it back. A to-scale band of real CoinGecko hourly closes for six xStocks (weekend 2026-W49, rebased to zero at Sunday's 22:00 UTC anchor close) shows what the rule may read and what traded after it, in hindsight; below it, the call and its hash must land in one Solana memo before Monday's 09:30 New York bell (the 2026-W50 mainnet memo is drawn as not yet sealed), and the scorer reads the call back from that memo." width="100%"></a>
</p>

Drawn from the code at commit `9a18fab`. Source: [`docs/architecture.html`](docs/architecture.html) (open it in a browser). The price lines in the CoinGecko band are real: hourly closes from the committed backtest fixture (`data/fixtures/backtest/inputs.json.gz`, 2026-W49), each rebased to zero at its own anchor close, with time to scale. They are single-pool closes (the largest pool per ticker), not the rule's volume-weighted price, and the vertical scale is shared and unlabelled. Every mono label names a file, function or literal that exists in this repo, and [`tests/architecture.test.ts`](tests/architecture.test.ts) checks each one (existence, not meaning), so a rename breaks the test instead of silently leaving the diagram wrong. The mainnet memo for 2026-W50 is not sealed yet, so its ticket shows only the fields fixed in advance and leaves the call and hash blank.
